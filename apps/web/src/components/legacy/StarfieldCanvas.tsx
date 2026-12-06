'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

function createStarTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const center = 16;
  const radius = 14;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, radius);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();

  return new THREE.CanvasTexture(canvas);
}

export function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'default',
      });
    } catch {
      return;
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isCoarseOrNarrow = () =>
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
    const isMobileInitial = isCoarseOrNarrow();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );
    camera.position.z = 20;

    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobileInitial ? 1.5 : 2));

    const starsGeometry = new THREE.BufferGeometry();
    const starsCount = isMobileInitial ? 1600 : 3200;
    const posArray = new Float32Array(starsCount * 3);
    for (let i = 0; i < starsCount * 3; i++) {
      posArray[i] = (Math.random() - 0.5) * 100;
    }
    starsGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));

    const starTexture = createStarTexture();
    const starsMaterial = new THREE.PointsMaterial({
      size: isMobileInitial ? 0.18 : 0.15,
      map: starTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      sizeAttenuation: true,
      depthWrite: false,
    });

    const starMesh = new THREE.Points(starsGeometry, starsMaterial);
    scene.add(starMesh);

    let targetX = 0;
    let targetY = 0;
    let scrollFactor = 0;
    let windowHalfX = window.innerWidth / 2;
    let windowHalfY = window.innerHeight / 2;
    let isTabVisible = !document.hidden;
    let animationFrameId: number | null = null;
    let disposed = false;
    let lastTimestamp = performance.now();
    let elapsedSeconds = 0;

    const handleMouseMove = (event: MouseEvent) => {
      targetX = (event.clientX - windowHalfX) * 0.0003;
      targetY = (event.clientY - windowHalfY) * 0.0003;
    };

    const handleScroll = () => {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollFactor = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    const handleResize = () => {
      windowHalfX = window.innerWidth / 2;
      windowHalfY = window.innerHeight / 2;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarseOrNarrow() ? 1.5 : 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    const animate = (now: number) => {
      if (disposed || !isTabVisible) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      elapsedSeconds += dt;

      if (isCoarseOrNarrow()) {
        // Gentle, low-overhead ambient cosmic drift + smooth scroll depth on touch screens
        const driftY = elapsedSeconds * 0.022 + scrollFactor * 0.45;
        const driftX = Math.sin(elapsedSeconds * 0.18) * 0.09 + scrollFactor * 0.18;
        starMesh.rotation.y += (driftY - starMesh.rotation.y) * Math.min(1, dt * 2.2);
        starMesh.rotation.x += (driftX - starMesh.rotation.x) * Math.min(1, dt * 2.2);
        camera.position.x = Math.sin(elapsedSeconds * 0.25) * 0.55;
        camera.position.y = Math.cos(elapsedSeconds * 0.2) * 0.35;
      } else {
        starMesh.rotation.y += 0.009 * dt;
        starMesh.rotation.x += 0.0048 * dt;
        starMesh.rotation.y += (targetX - (starMesh.rotation.y % 1)) * 0.05;
        starMesh.rotation.x += (targetY - (starMesh.rotation.x % 1)) * 0.05;
      }

      renderer.render(scene, camera);
      animationFrameId = requestAnimationFrame(animate);
    };

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible && !prefersReducedMotion && !disposed) {
        if (animationFrameId === null) {
          lastTimestamp = performance.now();
          animationFrameId = requestAnimationFrame(animate);
        }
      } else if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    window.addEventListener('resize', handleResize);
    if (prefersReducedMotion) {
      renderer.render(scene, camera);
    } else {
      handleScroll();
      document.addEventListener('mousemove', handleMouseMove, { passive: true });
      window.addEventListener('scroll', handleScroll, { passive: true });
      document.addEventListener('visibilitychange', handleVisibilityChange);
      animationFrameId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
      document.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', handleResize);
      starsGeometry.dispose();
      starsMaterial.dispose();
      starTexture?.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="background-container" aria-hidden="true">
      <canvas id="bg-canvas" ref={canvasRef} />
    </div>
  );
}
