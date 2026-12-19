import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  terrainDetail: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodPlanks: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  roofSlate: THREE.CanvasTexture;
  roofBump: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Subtle neutral terrain detail map (multiplied over vertex colors for rich grass/rock micro-grain)
  const [tdC, tdCtx] = createCanvas(512);
  tdCtx.fillStyle = '#efefef';
  tdCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 205 + Math.floor(Math.random() * 50);
    const sz = 1 + Math.random() * 3;
    tdCtx.fillStyle = `rgb(${v},${v + (Math.random() > 0.5 ? 2 : -2)},${v - 2})`;
    tdCtx.fillRect(x, y, sz, sz);
  }
  // Fine organic blade/pebble strokes
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const len = 3 + Math.random() * 6;
    const ang = Math.random() * Math.PI * 2;
    tdCtx.strokeStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(60,70,50,0.13)';
    tdCtx.lineWidth = 1;
    tdCtx.beginPath();
    tdCtx.moveTo(x, y);
    tdCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    tdCtx.stroke();
  }
  const terrainDetail = finalizeTexture(tdC, maxAnisotropy, true, 32, 32);

  // Terrain bump map (linear)
  const [tbC, tbCtx] = createCanvas(256);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8000; i++) {
    const v = 80 + Math.floor(Math.random() * 110);
    tbCtx.fillStyle = `rgb(${v},${v},${v})`;
    tbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  const terrainBump = finalizeTexture(tbC, maxAnisotropy, false, 36, 36);

  // 2. Alpine Stone Masonry
  const [swC, swCtx] = createCanvas(512);
  const [sbC, sbCtx] = createCanvas(512);
  swCtx.fillStyle = '#5a5852';
  swCtx.fillRect(0, 0, 512, 512);
  sbCtx.fillStyle = '#383838';
  sbCtx.fillRect(0, 0, 512, 512);
  const rows = 10;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -32;
    while (x < 512) {
      const w = 52 + Math.floor(Math.random() * 44);
      const tone = 112 + Math.floor(Math.random() * 42);
      const warm = Math.floor(Math.random() * 14) - 5;
      swCtx.fillStyle = `rgb(${tone + warm},${tone + 2},${tone - warm})`;
      swCtx.fillRect(x + 3, r * rowH + 3, w - 6, rowH - 6);
      // Highlight bevel top edge
      swCtx.fillStyle = 'rgba(255,250,240,0.14)';
      swCtx.fillRect(x + 3, r * rowH + 3, w - 6, 4);
      // Shadow bottom edge
      swCtx.fillStyle = 'rgba(20,18,16,0.22)';
      swCtx.fillRect(x + 3, (r + 1) * rowH - 6, w - 6, 4);

      const bv = 165 + Math.floor(Math.random() * 65);
      sbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      sbCtx.fillRect(x + 4, r * rowH + 4, w - 8, rowH - 8);
      // Speckles
      for (let k = 0; k < 22; k++) {
        const sp = tone + Math.floor(Math.random() * 34) - 17;
        swCtx.fillStyle = `rgb(${sp},${sp},${sp - 3})`;
        swCtx.fillRect(x + 5 + Math.random() * (w - 10), r * rowH + 5 + Math.random() * (rowH - 10), 3, 3);
      }
      x += w;
    }
  }
  const stoneWall = finalizeTexture(swC, maxAnisotropy, true, 1.5, 1.5);
  const stoneBump = finalizeTexture(sbC, maxAnisotropy, false, 1.5, 1.5);

  // 3. Weathered Alpine Timber Planks
  const [wpC, wpCtx] = createCanvas(512);
  const [wbC, wbCtx] = createCanvas(512);
  wpCtx.fillStyle = '#4e3522';
  wpCtx.fillRect(0, 0, 512, 512);
  wbCtx.fillStyle = '#404040';
  wbCtx.fillRect(0, 0, 512, 512);
  const planks = 8;
  const plankH = 512 / planks;
  for (let p = 0; p < planks; p++) {
    const baseR = 112 + Math.floor(Math.random() * 28);
    const baseG = 78 + Math.floor(Math.random() * 20);
    const baseB = 49 + Math.floor(Math.random() * 14);
    wpCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    wpCtx.fillRect(0, p * plankH + 2, 512, plankH - 4);
    wbCtx.fillStyle = '#c8c8c8';
    wbCtx.fillRect(0, p * plankH + 2, 512, plankH - 4);
    for (let g = 0; g < 36; g++) {
      const gy = p * plankH + 3 + Math.random() * (plankH - 6);
      wpCtx.strokeStyle = Math.random() > 0.5 ? 'rgba(60,36,20,0.28)' : 'rgba(185,140,95,0.16)';
      wpCtx.lineWidth = 1 + Math.random() * 1.5;
      wpCtx.beginPath();
      wpCtx.moveTo(0, gy);
      wpCtx.bezierCurveTo(170, gy + (Math.random() - 0.5) * 6, 340, gy + (Math.random() - 0.5) * 6, 512, gy);
      wpCtx.stroke();
    }
  }
  const woodPlanks = finalizeTexture(wpC, maxAnisotropy, true, 1.5, 1.5);
  const woodBump = finalizeTexture(wbC, maxAnisotropy, false, 1.5, 1.5);

  // 4. Slate / Wood Shingle Roof
  const [rfC, rfCtx] = createCanvas(512);
  const [rbC, rbCtx] = createCanvas(512);
  rfCtx.fillStyle = '#2d323a';
  rfCtx.fillRect(0, 0, 512, 512);
  rbCtx.fillStyle = '#303030';
  rbCtx.fillRect(0, 0, 512, 512);
  const tileRows = 12;
  const tileH = 512 / tileRows;
  for (let r = 0; r < tileRows; r++) {
    const offset = (r % 2) * 20;
    for (let x = -offset; x < 512; x += 40) {
      const t = 58 + Math.floor(Math.random() * 32);
      rfCtx.fillStyle = `rgb(${t + 4},${t + 8},${t + 16})`;
      rfCtx.fillRect(x + 2, r * tileH + 2, 36, tileH - 3);
      rfCtx.fillStyle = 'rgba(200,215,235,0.08)';
      rfCtx.fillRect(x + 2, r * tileH + 2, 36, 4);
      rfCtx.fillStyle = 'rgba(10,12,18,0.45)';
      rfCtx.fillRect(x + 2, (r + 1) * tileH - 4, 36, 4);

      const bv = 150 + Math.floor(Math.random() * 70);
      rbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      rbCtx.fillRect(x + 2, r * tileH + 2, 36, tileH - 4);
    }
  }
  const roofSlate = finalizeTexture(rfC, maxAnisotropy, true, 2, 2);
  const roofBump = finalizeTexture(rbC, maxAnisotropy, false, 2, 2);

  // 5. Bark
  const [bkC, bkCtx] = createCanvas(256);
  bkCtx.fillStyle = '#473425';
  bkCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const h = 14 + Math.random() * 34;
    const t = 45 + Math.floor(Math.random() * 48);
    bkCtx.fillStyle = `rgb(${t + 18},${t + 4},${t - 8})`;
    bkCtx.fillRect(x, y, 2 + Math.random() * 4, h);
  }
  const bark = finalizeTexture(bkC, maxAnisotropy, true, 1, 2);

  // 6. Plaster wall (chalet upper facade)
  const [plC, plCtx] = createCanvas(256);
  plCtx.fillStyle = '#dfd5c3';
  plCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 198 + Math.floor(Math.random() * 38);
    plCtx.fillStyle = `rgb(${v},${v - 9},${v - 22})`;
    plCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const plasterWall = finalizeTexture(plC, maxAnisotropy, true, 1, 1);

  // 7. Radial contact shadow sprite
  const [csC, csCtx] = createCanvas(128);
  const csGrad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.58)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.needsUpdate = true;

  // 8. Soft glow sprite for fireflies, magic spells, stars, campfire sparks
  const [glC, glCtx] = createCanvas(128);
  const glGrad = glCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255,255,255,1)');
  glGrad.addColorStop(0.28, 'rgba(255,255,255,0.65)');
  glGrad.addColorStop(0.7, 'rgba(255,255,255,0.14)');
  glGrad.addColorStop(1, 'rgba(255,255,255,0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(glC);
  glowSprite.colorSpace = THREE.SRGBColorSpace;
  glowSprite.needsUpdate = true;

  return {
    terrainDetail,
    terrainBump,
    stoneWall,
    stoneBump,
    woodPlanks,
    woodBump,
    roofSlate,
    roofBump,
    bark,
    contactShadow,
    glowSprite,
    plasterWall,
    dispose: () => {
      terrainDetail.dispose();
      terrainBump.dispose();
      stoneWall.dispose();
      stoneBump.dispose();
      woodPlanks.dispose();
      woodBump.dispose();
      roofSlate.dispose();
      roofBump.dispose();
      bark.dispose();
      contactShadow.dispose();
      glowSprite.dispose();
      plasterWall.dispose();
    },
  };
}
