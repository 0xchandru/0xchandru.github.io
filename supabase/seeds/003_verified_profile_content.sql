-- ============================================================================
-- Seed 003: Verified Profile, Education, Skills, Certifications, Draft Projects
-- ============================================================================
-- Experience starts empty unless verified records exist.
-- Sample projects start as 'draft' for owner review.

INSERT INTO public.profile (
  is_primary,
  full_name,
  handle,
  primary_role,
  secondary_positioning,
  location,
  email,
  tagline,
  alternative_tagline,
  hero_summary,
  about_markdown
)
VALUES (
  true,
  'Chandraprakash C',
  '0xchandru',
  'Full-Stack Developer',
  'Cybersecurity & Blue Team Fundamentals (Security-Conscious Engineering)',
  'Tamil Nadu, India',
  'chandraprakash.codes@gmail.com',
  'Building scalable and user-focused web applications.',
  'Turning ideas into reliable digital experiences.',
  'Full-Stack Developer crafting modern React & Next.js interfaces, TypeScript/Node.js & Python FastAPI backends, and PostgreSQL/Redis architectures—with a security-conscious engineering foundation.',
  'I am Chandraprakash C (0xchandru), a Computer Science graduate (B.Sc. Computer Science, G.T.N. Arts College, Dindigul — CGPA 8.01, Class of 2026) focused on designing, building, and deploying full-stack web applications end to end.'
)
ON CONFLICT (is_primary) WHERE is_primary = true DO NOTHING;

INSERT INTO public.education (
  degree, institution, university, start_year, end_year, cgpa, sort_order, published
)
VALUES (
  'B.Sc. Computer Science',
  'G.T.N. Arts College, Dindigul',
  'Madurai Kamaraj University',
  2023,
  2026,
  '8.01',
  1,
  true
)
ON CONFLICT (degree, institution, start_year) DO NOTHING;

INSERT INTO public.skill_groups (slug, name, description, is_secondary_edge, sort_order, published)
VALUES
  ('frontend', 'Frontend Engineering', 'Modern component systems and responsive UI', false, 1, true),
  ('backend', 'Backend & API Engineering', 'Structured REST APIs, validation, and auth middleware', false, 2, true),
  ('databases', 'Databases & Caching', 'Relational data modelling, SQL optimization, and caching', false, 3, true),
  ('cloud-devops', 'Cloud, DevOps & Platforms', 'Deployment pipelines, DNS, object storage, and containers', false, 4, true),
  ('scripting', 'Scripting & Automation', 'Automation, CLI tooling, and pattern matching', false, 5, true),
  ('security-edge', 'Security-Conscious Engineering', 'Secondary engineering edge informed by Blue Team fundamentals', true, 6, true)
ON CONFLICT (slug) DO NOTHING;

WITH grp AS (SELECT id, slug FROM public.skill_groups)
INSERT INTO public.skills (group_id, name, category_key, sort_order, published)
SELECT grp.id, v.name, v.category_key, v.sort_order, true
FROM (
  VALUES
    ('frontend', 'HTML5', 'frontend', 1),
    ('frontend', 'CSS3', 'frontend', 2),
    ('frontend', 'JavaScript', 'languages', 3),
    ('frontend', 'TypeScript', 'languages', 4),
    ('frontend', 'React.js', 'frontend', 5),
    ('frontend', 'Next.js', 'frontend', 6),
    ('backend', 'Node.js', 'backend', 1),
    ('backend', 'Python', 'languages', 2),
    ('backend', 'FastAPI', 'backend', 3),
    ('databases', 'PostgreSQL', 'databases', 1),
    ('databases', 'MySQL', 'databases', 2),
    ('databases', 'SQLite', 'databases', 3),
    ('databases', 'Redis', 'databases', 4),
    ('cloud-devops', 'Git', 'tools', 1),
    ('cloud-devops', 'GitHub', 'tools', 2),
    ('cloud-devops', 'GitLab', 'tools', 3),
    ('cloud-devops', 'Postman', 'tools', 4),
    ('cloud-devops', 'Vercel', 'tools', 5),
    ('cloud-devops', 'Cloudflare R2', 'tools', 6),
    ('cloud-devops', 'Supabase', 'databases', 7),
    ('cloud-devops', 'Docker', 'tools', 8),
    ('scripting', 'Bash', 'languages', 1),
    ('scripting', 'SQL', 'languages', 2),
    ('security-edge', 'Splunk', 'tools', 1),
    ('security-edge', 'Sysmon', 'tools', 2),
    ('security-edge', 'Zeek', 'tools', 3),
    ('security-edge', 'Velociraptor', 'tools', 4),
    ('security-edge', 'Wireshark', 'tools', 5),
    ('security-edge', 'Burp Suite', 'tools', 6),
    ('security-edge', 'Nmap', 'tools', 7)
) AS v(group_slug, name, category_key, sort_order)
JOIN grp ON grp.slug = v.group_slug
ON CONFLICT (group_id, name) DO NOTHING;

INSERT INTO public.certifications (
  title, issuer, classification, credential_url, description, editorial_state, visible, sort_order
)
VALUES
  (
    'Google Cybersecurity Professional Certificate',
    'Google / Coursera',
    'certification',
    NULL,
    'Completed Google Cybersecurity Professional Certificate program.',
    'published',
    true,
    1
  ),
  (
    'IBM Cybersecurity Analyst Professional Certificate',
    'IBM / Coursera',
    'certification',
    NULL,
    'Completed IBM Cybersecurity Analyst Professional Certificate program.',
    'published',
    true,
    2
  ),
  (
    'IBM Cybersecurity Fundamentals',
    'IBM',
    'course',
    NULL,
    'Completed IBM Cybersecurity Fundamentals credential.',
    'published',
    true,
    3
  ),
  (
    'SOC Level 1 Learning Path',
    'TryHackMe',
    'learning_path',
    'https://tryhackme.com/p/0xchandru',
    'Hands-on Blue Team and SOC Level 1 learning path on TryHackMe.',
    'published',
    true,
    4
  )
ON CONFLICT (title, issuer) DO NOTHING;

-- Draft project seeds for owner review before publishing
INSERT INTO public.projects (
  slug, title, subtitle, category, status, editorial_state, summary, highlights, tech_stack, integrations, github_url, featured, sort_order
)
VALUES
  (
    'secops-console',
    'SecOps Console',
    'Full-Stack Web Application · Operations Dashboard',
    'Full-Stack Web Application',
    'completed',
    'draft',
    'Centralized full-stack web dashboard for security alert triage, indicator enrichment, and automated investigation workflows.',
    '["Built interactive multi-view React frontend for alert filtering, triage queue state, and IOC inspection","Designed Node.js REST API layer backed by PostgreSQL persistence and Redis caching for fast enrichment lookups","Integrated external intelligence APIs with structured error handling and workflow automation"]'::jsonb,
    ARRAY['React.js', 'Node.js', 'PostgreSQL', 'Redis'],
    ARRAY['External Threat Intelligence APIs'],
    'https://github.com/0xchandru/secops',
    true,
    1
  ),
  (
    'threatlens',
    'ThreatLens',
    'Full-Stack Data Aggregation · Python & React',
    'Full-Stack Aggregation Platform',
    'completed',
    'draft',
    'Multi-source threat intelligence aggregation web platform querying VirusTotal, AbuseIPDB, AlienVault OTX, URLhaus, and GreyNoise concurrently.',
    '["Built asynchronous Python + FastAPI backend executing parallel lookups (asyncio) across 5 external intelligence APIs","Implemented weighted composite scoring engine and normalized responses for IPs, domains, and file hashes","Built React + Vite interface backed by SQLite / PostgreSQL result persistence"]'::jsonb,
    ARRAY['Python', 'FastAPI', 'React.js', 'Vite', 'PostgreSQL', 'SQLite'],
    ARRAY['VirusTotal', 'AbuseIPDB', 'AlienVault OTX', 'URLhaus', 'GreyNoise'],
    'https://github.com/0xchandru/threatlens',
    true,
    2
  ),
  (
    'soc-home-lab',
    'SOC Home Lab',
    'Systems & Telemetry Infrastructure Lab',
    'Infrastructure & Telemetry Lab',
    'lab',
    'draft',
    'Multi-VM Linux and Windows telemetry lab wiring Splunk Enterprise, Sysmon, Zeek, and Velociraptor for end-to-end log ingestion and network analysis.',
    '["Configured Ubuntu Server and Windows virtual machines with Splunk Universal Forwarder shipping structured telemetry","Instrumented Windows endpoints using Sysmon + Velociraptor and captured network protocol metadata via Zeek"]'::jsonb,
    ARRAY['Splunk', 'Ubuntu Server', 'Windows', 'Sysmon', 'Zeek', 'Velociraptor'],
    ARRAY['Splunk Universal Forwarder'],
    'https://github.com/0xchandru/SOC-Home-Lab',
    true,
    3
  )
ON CONFLICT (slug) DO NOTHING;
