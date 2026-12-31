import brand from '@brand';

/** Copies the client's colours into CSS variables, which the Tailwind theme reads. */
export function applyBrand(): void {
  for (const [name, value] of Object.entries(brand.colors)) {
    const variable = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    document.documentElement.style.setProperty(`--brand-${variable}`, value);
  }
}
export { brand };
