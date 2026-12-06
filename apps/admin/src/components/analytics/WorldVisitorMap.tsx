import { useState } from 'react';

export interface CountryGeoPoint {
  country: string;
  countryCode: string;
  activeUsers: number;
  totalUsers: number;
  sessions: number;
  engagementRate: number;
}

const CONTINENT_PATHS = [
  // North America
  'M 95 95 L 220 70 L 295 105 L 315 160 L 250 220 L 200 245 L 155 215 L 120 165 Z',
  // Greenland
  'M 340 42 L 405 32 L 420 75 L 375 96 L 345 78 Z',
  // South America
  'M 235 265 L 320 265 L 355 325 L 325 425 L 265 445 L 245 360 Z',
  // Europe
  'M 445 75 L 555 68 L 575 115 L 545 148 L 465 152 L 442 118 Z',
  // Africa
  'M 440 168 L 545 162 L 585 225 L 555 340 L 495 375 L 455 295 L 425 225 Z',
  // Asia
  'M 565 72 L 820 82 L 860 160 L 810 235 L 705 265 L 605 245 L 550 175 Z',
  // India Subcontinent highlight wedge
  'M 685 205 L 735 205 L 712 275 L 680 235 Z',
  // Japan Archipelago
  'M 845 145 L 865 140 L 870 185 L 850 190 Z',
  // Australia
  'M 760 315 L 865 310 L 885 385 L 800 405 L 755 365 Z',
];

const COUNTRY_COORDS: Record<string, [number, number]> = {
  IN: [20.59, 78.96],
  India: [20.59, 78.96],
  US: [37.09, -95.71],
  'United States': [37.09, -95.71],
  GB: [55.37, -3.43],
  'United Kingdom': [55.37, -3.43],
  DE: [51.16, 10.45],
  Germany: [51.16, 10.45],
  PL: [51.91, 19.14],
  Poland: [51.91, 19.14],
  CA: [56.13, -106.34],
  Canada: [56.13, -106.34],
  FR: [46.22, 2.21],
  France: [46.22, 2.21],
  NL: [52.13, 5.29],
  Netherlands: [52.13, 5.29],
  SG: [1.35, 103.81],
  Singapore: [1.35, 103.81],
  AE: [23.42, 53.84],
  'United Arab Emirates': [23.42, 53.84],
  AU: [-25.27, 133.77],
  Australia: [-25.27, 133.77],
  JP: [36.2, 138.25],
  Japan: [36.2, 138.25],
  BR: [-14.23, -51.92],
  Brazil: [-14.23, -51.92],
  ID: [-0.78, 113.92],
  Indonesia: [-0.78, 113.92],
  SE: [60.12, 18.64],
  Sweden: [60.12, 18.64],
  ES: [40.46, -3.74],
  Spain: [40.46, -3.74],
  IT: [41.87, 12.56],
  Italy: [41.87, 12.56],
  RU: [61.52, 105.31],
  Russia: [61.52, 105.31],
  CN: [35.86, 104.19],
  China: [35.86, 104.19],
  KR: [35.9, 127.76],
  'South Korea': [35.9, 127.76],
  MX: [23.63, -102.55],
  Mexico: [23.63, -102.55],
  ZA: [-30.55, 22.93],
  'South Africa': [-30.55, 22.93],
  NG: [9.08, 8.67],
  Nigeria: [9.08, 8.67],
  PK: [30.37, 69.34],
  Pakistan: [30.37, 69.34],
  BD: [23.68, 90.35],
  Bangladesh: [23.68, 90.35],
  LK: [7.87, 80.77],
  'Sri Lanka': [7.87, 80.77],
  MY: [4.21, 101.97],
  Malaysia: [4.21, 101.97],
  VN: [14.05, 108.27],
  Vietnam: [14.05, 108.27],
};

function projectEquirectangular(lat: number, lng: number): [number, number] {
  const x = ((lng + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 480;
  return [x, y];
}

export default function WorldVisitorMap({
  countries,
  selectedCountry,
  onSelectCountry,
}: {
  countries: CountryGeoPoint[];
  selectedCountry?: string;
  onSelectCountry?: (country: string) => void;
}) {
  const [hovered, setHovered] = useState<CountryGeoPoint | null>(null);

  const totalUsers = Math.max(
    1,
    countries.reduce((sum, c) => sum + c.activeUsers, 0),
  );
  const maxCountryUsers = Math.max(1, ...countries.map((c) => c.activeUsers));

  const plotted = countries
    .map((c) => {
      const coords = COUNTRY_COORDS[c.countryCode] ?? COUNTRY_COORDS[c.country];
      if (!coords) return null;
      const [cx, cy] = projectEquirectangular(coords[0], coords[1]);
      const radius = 5 + (c.activeUsers / maxCountryUsers) * 14;
      return { ...c, cx, cy, radius };
    })
    .filter((v): v is NonNullable<typeof v> => Boolean(v));

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 sm:p-4">
        <svg
          viewBox="0 0 1000 480"
          className="h-auto w-full"
          role="img"
          aria-label="Global Visitor Distribution Map"
        >
          {/* Latitude dashed gridlines */}
          {[120, 240, 360].map((y) => (
            <line
              key={y}
              x1="40"
              x2="960"
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.07}
              strokeDasharray="4 6"
            />
          ))}

          {/* Continental landmass silhouettes */}
          {CONTINENT_PATHS.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="currentColor"
              fillOpacity={0.08}
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={1}
            />
          ))}

          {/* Scaled Interactive Markers */}
          {plotted.map((item) => {
            const isSelected = selectedCountry === item.country;
            const isHover = hovered?.country === item.country;
            const accent = isSelected || isHover ? '#10b981' : '#2563eb';
            return (
              <g
                key={item.country}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectCountry?.(item.country)}
              >
                <circle
                  cx={item.cx}
                  cy={item.cy}
                  r={item.radius + 5}
                  fill={accent}
                  fillOpacity={0.22}
                />
                <circle
                  cx={item.cx}
                  cy={item.cy}
                  r={item.radius}
                  fill={accent}
                  stroke="#fff"
                  strokeWidth={1.75}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        {hovered ? (
          <span>
            <strong className="text-[var(--text-primary)]">{hovered.country}</strong> ·{' '}
            <span className="font-mono">{hovered.activeUsers.toLocaleString()}</span> users (
            {((hovered.activeUsers / totalUsers) * 100).toFixed(1)}%) ·{' '}
            <span className="font-mono">{hovered.sessions.toLocaleString()}</span> sessions
          </span>
        ) : (
          <span>
            Hover a marker for country breakdown, or click any bubble to filter analytics.
          </span>
        )}
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {plotted.length} mapped regions
        </span>
      </div>
    </div>
  );
}
