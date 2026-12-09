import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { PreviewContext } from "./previewContext";
import PreviewDialog from "./PreviewDialog";

export default function PreviewProvider({ children }) {
  const location = useLocation();
  const renderer = useRef();
  const active = useRef(false);
  const wantsModal = useRef(false);
  const [selection, setSelection] = useState(null);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; renderer.current?.dispose(); renderer.current = undefined; };
  }, []);

  const attach = useCallback(view => {
    let attached = true;
    let unregister;
    import("./previewRenderer").then(({ createPreviewRenderer }) => {
      if (!attached || !active.current) return;
      if (renderer.current === undefined || renderer.current?.disposed) {
        renderer.current = createPreviewRenderer();
        renderer.current?.modal(wantsModal.current);
      }
      if (renderer.current) unregister = renderer.current.register(view);
      else {
        view.element.dataset.previewState = "unavailable";
        view.onState?.("unavailable");
      }
    }).catch(() => {
      if (attached) {
        view.element.dataset.previewState = "unavailable";
        view.onState?.("unavailable");
      }
    });
    return () => { attached = false; unregister?.(); };
  }, []);

  const close = useCallback(() => {
    wantsModal.current = false;
    renderer.current?.modal(false);
    window.dispatchEvent(new CustomEvent("polyhubpreviewchange", { detail: false }));
    setSelection(null);
  }, []);

  const open = useCallback((model, options, trigger) => {
    wantsModal.current = true;
    renderer.current?.modal(true);
    window.dispatchEvent(new CustomEvent("polyhubpreviewchange", { detail: true }));
    setSelection({ model, ...options, trigger, route: location.key });
  }, [location.key]);

  useLayoutEffect(() => {
    if (selection && selection.route !== location.key) close();
  }, [location.key, selection, close]);

  return <PreviewContext.Provider value={{ attach, open }}>
    {children}
    {selection?.route === location.key && <PreviewDialog selection={selection} onClose={close} />}
  </PreviewContext.Provider>;
}
