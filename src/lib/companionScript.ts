import companionRaw from '../../companion/local-companion.mjs?raw';

export function downloadCompanionScript(): void {
  const blob = new Blob([companionRaw], { type: 'application/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'omni-local-companion.mjs';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
