import React, { useRef, useEffect, useState } from 'react';

interface DrawingCanvasProps {
  onSave: (image: string) => void;
  onCancel: () => void;
  initialImage?: string | null;
}

const COLORS = ['#222222', '#e53935', '#1e88e5', '#43a047', '#fbc02d', '#8e24aa'];
const SIZES = [2, 4, 8];

const DrawingCanvas: React.FC<DrawingCanvasProps> = ({ onSave, onCancel, initialImage }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const dims = useRef({ w: 0, h: 0 });
  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);

  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(SIZES[1]);
  const [eraser, setEraser] = useState(false);

  // Init canvas with a white "sheet", crisp on hi-dpi screens
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    // leave room for overlay padding (16*2) + modal padding (20*2) horizontally
    const logicalW = Math.min(window.innerWidth - 72, 520);
    // leave room for title, toolbar (may wrap), footer and gaps vertically
    const logicalH = Math.max(Math.min(window.innerHeight - 300, Math.round(logicalW * 0.85)), 200);
    dims.current = { w: logicalW, h: logicalH };
    canvas.style.width = logicalW + 'px';
    canvas.style.height = logicalH + 'px';
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, logicalW, logicalH);
    ctxRef.current = ctx;

    // Reopen an existing sketch for retouching
    if (initialImage) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, logicalW, logicalH);
      img.src = initialImage;
    }
  }, [initialImage]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (dims.current.w / rect.width),
      y: (e.clientY - rect.top) * (dims.current.h / rect.height),
    };
  };

  const strokeWidth = () => (eraser ? size * 4 : size);
  const strokeColor = () => (eraser ? '#ffffff' : color);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const ctx = ctxRef.current;
    if (!ctx) return;
    canvasRef.current?.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = getPos(e);
    // a single tap leaves a dot
    ctx.fillStyle = strokeColor();
    ctx.beginPath();
    ctx.arc(p.x, p.y, strokeWidth() / 2, 0, Math.PI * 2);
    ctx.fill();
    lastPoint.current = p;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = ctxRef.current;
    const lp = lastPoint.current;
    if (!ctx || !lp) return;
    const p = getPos(e);
    ctx.strokeStyle = strokeColor();
    ctx.lineWidth = strokeWidth();
    ctx.beginPath();
    ctx.moveTo(lp.x, lp.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPoint.current = p;
  };

  const stop = () => {
    drawing.current = false;
    lastPoint.current = null;
  };

  const clear = () => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dims.current.w, dims.current.h);
  };

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSave(canvas.toDataURL('image/png'));
  };

  return (
    <div className="drawing-overlay" onClick={onCancel}>
      <div className="drawing-modal" onClick={e => e.stopPropagation()}>
        <h3 className="drawing-title">{initialImage ? 'Edit sketch' : 'Sketch'}</h3>
        <div className="drawing-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="drawing-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
          />
        </div>
        <div className="drawing-toolbar">
          {COLORS.map(c => (
            <button
              key={c}
              type="button"
              className={`drawing-swatch${color === c && !eraser ? ' active' : ''}`}
              style={{ background: c }}
              title="Color"
              onClick={() => { setColor(c); setEraser(false); }}
            />
          ))}
          <span className="drawing-sep" />
          {SIZES.map(s => (
            <button
              key={s}
              type="button"
              className={`drawing-size${size === s ? ' active' : ''}`}
              title={`Brush ${s}px`}
              onClick={() => setSize(s)}
            >
              <span style={{ width: s + 4, height: s + 4 }} />
            </button>
          ))}
          <span className="drawing-sep" />
          <button
            type="button"
            className={`btn btn-secondary btn-sm${eraser ? ' drawing-eraser-on' : ''}`}
            title="Eraser"
            onClick={() => setEraser(e => !e)}
          >🧽</button>
          <button type="button" className="btn btn-secondary btn-sm" title="Clear" onClick={clear}>🗑️</button>
        </div>
        <div className="drawing-footer">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-move" onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
};

export default DrawingCanvas;
