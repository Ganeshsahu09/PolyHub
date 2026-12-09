import { useProductPreview } from "./previewContext";

export default function PreviewButton({ model, owner = false, path, className = "button-secondary" }) {
  const { open } = useProductPreview();
  return <button type="button" className={className} aria-haspopup="dialog" onClick={event =>
    open(model, { owner, path }, event.currentTarget)}>Preview 3D</button>;
}
