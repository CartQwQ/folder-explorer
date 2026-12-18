import { motion } from "motion/react";
import { useLayoutEffect, useRef, type PointerEvent } from "react";
import { t } from "../i18n";
import { coloros, couiSpring } from "./colorosMotion";
import { useAnimation, useReducedMotion } from "./store";

type Props = {
  name: string;
  edit: boolean;
  onEdit: () => void;
  onFinish: (value: string | null) => void;
  onGrab?: (e: PointerEvent) => void;
};

/** 标题保留原来的排版，输入层独立展开。收起时立即释放焦点，不等待退场动画。 */
export function FolderName({ name, edit, onEdit, onFinish, onGrab }: Props) {
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const spring = reduced ? { duration: 0 } : couiSpring({ animation }, 0.26, 0.36);
  const fade = reduced ? { duration: 0 } : coloros.headerClose({ animation });
  useLayoutEffect(() => {
    if (!edit) return;
    done.current = false;
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, [edit]);

  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    onFinish(save ? ref.current?.value.trim() || null : null);
  };

  return (
    <>
      <motion.span
        className="folder-name"
        initial={false}
        animate={{ opacity: edit ? 0 : 1, scale: edit && !reduced ? 0.92 : 1, y: edit && !reduced ? 3 : 0 }}
        transition={{ default: spring, opacity: fade }}
        aria-hidden={edit}
        onPointerDown={(e) => {
          e.stopPropagation();
          onGrab?.(e);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!onGrab) onEdit();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (onGrab) onEdit();
        }}
      >
        {name}
      </motion.span>
      <motion.span
        className="folder-name-field"
        initial={edit && !reduced ? { opacity: 0, scaleX: 0.44 } : false}
        animate={{ opacity: edit ? 1 : 0, scaleX: edit || reduced ? 1 : 0.44 }}
        transition={{ default: spring, opacity: fade }}
        style={{ pointerEvents: edit ? "auto" : "none" }}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {edit && (
          <input
            ref={ref}
            aria-label={t.rename}
            defaultValue={name}
            spellCheck={false}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                finish(e.key === "Enter");
              }
            }}
            onBlur={() => finish(true)}
          />
        )}
      </motion.span>
    </>
  );
}
