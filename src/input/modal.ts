// N1: a dialog over the tactical view (naming the partner). While one is open the view is not
// being played: the controls rest, the pointer is released and the gamepad drives its cursor, as in
// the other layers; closing it takes the pointer back. The UI opens and closes it (ui/components/Rest.tsx).

type Listener = (open: boolean) => void;

let current: string | null = null;
const listeners = new Set<Listener>();

/** Open (`id`) or close (null) the dialog. */
export function setModal(id: string | null): void {
  if (current === id) return;
  const was = current !== null;
  current = id;
  if (was !== (id !== null)) for (const l of listeners) l(id !== null);
}

export function modalOpen(): boolean {
  return current !== null;
}

export function onModal(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
