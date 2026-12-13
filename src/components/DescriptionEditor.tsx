import React from 'react';
import { getTaskImageUrl } from '../supabaseApi';

interface DescriptionEditorProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
}

/** Paste screenshots directly into a description. Images are resized and stored as
 * self-contained Markdown data URLs, so they travel with the task description. */
const DescriptionEditor: React.FC<DescriptionEditorProps> = ({ id, value, onChange, placeholder, onKeyDown }) => {
  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const item = Array.from(e.clipboardData.items).find(entry => entry.type.startsWith('image/'));
    const file = item?.getAsFile() || Array.from(e.clipboardData.files).find(entry => entry.type.startsWith('image/')) || null;
    if (!file) return;
    e.preventDefault();
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    try {
      const source = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(source.width, source.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
      source.close();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length > 1_800_000) {
        alert('Image is too large to attach. Try a smaller screenshot.');
        return;
      }
      const reference = `\n![Reference image](${dataUrl})\n`;
      const next = value.slice(0, start) + reference + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(start + reference.length, start + reference.length);
      });
    } catch {
      alert('Could not attach this image. Try copying the screenshot again.');
    }
  };

  return <>
    <textarea id={id} name="description" className="form-input form-textarea" value={value}
      onChange={e => onChange(e.target.value)} onPaste={handlePaste} onKeyDown={onKeyDown}
      placeholder={placeholder} />
    <p className="form-hint">Puoi incollare uno screenshot qui con Ctrl+V. L’immagine viene compressa e caricata quando salvi il task.</p>
  </>;
};

/** Tells whether a description carries a pasted image (inline data URL or stored file). */
export const hasDescriptionImage = (text: string): boolean =>
  /!\[[^\]]*\]\((?:data:image\/|storage:)/.test(text);

export const TaskDescription = React.forwardRef<HTMLDivElement, { text: string }>(({ text }, ref) => {
  const segments = text.split(/(!\[[^\]]*\]\((?:data:image\/[^)]+|storage:[^\s)]+)\))/g);
  return <div ref={ref} className="task-description">{segments.map((segment, index) => {
    const stored = segment.match(/^!\[([^\]]*)\]\(storage:([^\s)]+)\)$/);
    if (stored) return <StoredTaskImage key={index} path={stored[2]} alt={stored[1] || 'Task reference'} />;
    const match = segment.match(/^!\[([^\]]*)\]\((data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+)\)$/);
    if (match) return <a className="task-reference-link" href={match[2]} target="_blank" rel="noreferrer" key={index} title="Open reference image"><img className="task-reference-image" src={match[2]} alt={match[1] || 'Task reference'} /></a>;
    return segment ? <span className="task-description-text" key={index}>{segment}</span> : null;
  })}</div>;
});
TaskDescription.displayName = 'TaskDescription';

const StoredTaskImage: React.FC<{ path: string; alt: string }> = ({ path, alt }) => {
  const [url, setUrl] = React.useState('');
  React.useEffect(() => {
    let active = true;
    getTaskImageUrl(path).then(value => { if (active) setUrl(value); }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  if (!url) return <span className="task-reference-loading">Loading image…</span>;
  return <a className="task-reference-link" href={url} target="_blank" rel="noreferrer" title="Open reference image"><img className="task-reference-image" src={url} alt={alt} /></a>;
};

export default DescriptionEditor;
