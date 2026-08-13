/**
 * components/ui/RagBadge.jsx
 *
 * Kept as a thin re-export so the ~dozen existing import sites keep working.
 * The implementation moved to Rag.jsx, which also provides RagDot for dense
 * lists — see the note there on why RAG never relies on colour alone.
 *
 * The `dark` prop is accepted and ignored: the badge now resolves its colours
 * through theme-aware tokens, so it no longer needs to be told which theme it
 * is in. That was the source of a class of bug where a caller forgot to pass
 * it and the badge silently painted light-theme colours on a dark surface.
 */

export { default } from "./Rag.jsx";
export { RagDot, ragTone } from "./Rag.jsx";
