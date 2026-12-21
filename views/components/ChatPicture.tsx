import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { loadChatPicture } from '../../controllers/client/services/chatPictures';
import BlobImage from './BlobImage';

const MAX_MB = 5; // the same limit as the backend
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// A picture inside a chat bubble. Only the two people in the chat may see it, so it is loaded with the login cookie.
export function ChatPicture({ url }: { url: string }) {
  return <BlobImage src={url} load={loadChatPicture} alt="Picture in this chat" className="chat-img" fallbackText="Picture unavailable" />;
}

// The picture button next to the message box.
export function AttachButton({ onPick, onError, disabled }: { onPick: (file: File) => void; onError: (message: string) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);

  function chosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be chosen again later
    if (!file) return;
    if (!OK_TYPES.includes(file.type)) return onError('Choose a JPG, PNG or WebP picture');
    if (file.size > MAX_MB * 1024 * 1024) return onError(`That picture is bigger than ${MAX_MB} MB`);
    onPick(file);
  }

  return (
    <>
      <input ref={input} type="file" accept={OK_TYPES.join(',')} hidden onChange={chosen} />
      <button type="button" className="secondary attach-btn" aria-label="Attach a picture" title="Attach a picture" disabled={disabled} onClick={() => input.current?.click()}>
        <ImagePlus size={18} />
      </button>
    </>
  );
}

// The chosen picture, shown above the message box until it is sent.
export function AttachPreview({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="chat-attach">
      {src && <img src={src} alt="The picture you are about to send" />}
      <span className="muted small chat-attach-name">{file.name}</span>
      <button type="button" className="icon-btn" aria-label="Remove the picture" disabled={disabled} onClick={onRemove}>
        <X size={16} />
      </button>
    </div>
  );
}
