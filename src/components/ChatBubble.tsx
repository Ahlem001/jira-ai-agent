import { useState, useEffect, useRef } from "react";
import { MessageCircle, X } from "lucide-react";

const SZ = 56;

export default function ChatBubble() {
  const [pos, setPos] = useState(() => ({
    x: window.innerWidth - SZ - 24,
    y: window.innerHeight - SZ - 24,
  }));
  const [open, setOpen] = useState(false);
  const drag = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!drag.current) return;
      const dx = Math.abs(e.clientX - drag.current.startX);
      const dy = Math.abs(e.clientY - drag.current.startY);
      if (dx > 4 || dy > 4) drag.current.moved = true;
      setPos({
        x: e.clientX - (drag.current.startX - drag.current.origX),
        y: e.clientY - (drag.current.startY - drag.current.origY),
      });
    };
    const onUp = () => {
      if (!drag.current) return;
      const wasDrag = drag.current.moved;
      drag.current = null;
      if (!wasDrag) setOpen(v => !v);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  return (
    <>
      {open && (
        <div
          style={{
            position: "fixed",
            right: 24,
            bottom: SZ + 20,
            zIndex: 9998,
            width: 420,
            height: 560,
            borderRadius: 16,
            overflow: "hidden",
            boxShadow: "0 8px 32px rgba(0,0,0,.18)",
          }}
        >
          <div className="flex items-center justify-between bg-gradient-to-r from-blue-600 to-blue-700 text-white px-4 py-2.5 text-sm font-bold">
            <span>AI Assistant</span>
            <button onClick={() => setOpen(false)} className="cursor-pointer hover:opacity-70">
              <X size={18} />
            </button>
          </div>
          <iframe
            src="http://localhost:3002"
            className="w-full border-0"
            style={{ height: "calc(100% - 44px)" }}
            title="AI Assistant"
          />
        </div>
      )}
      <div
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          drag.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false };
        }}
        style={{
          position: "fixed",
          left: pos.x,
          top: pos.y,
          zIndex: 9999,
          width: SZ,
          height: SZ,
        }}
        className="rounded-full bg-gradient-to-br from-blue-500 to-blue-700 shadow-lg shadow-blue-500/50 flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform select-none"
      >
        {open ? <X size={24} className="text-white pointer-events-none" /> : <MessageCircle size={24} className="text-white pointer-events-none" />}
      </div>
    </>
  );
}
