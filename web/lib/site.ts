import catalog from "./catalog.json";

export interface Prop { name: string; type: string; default: string; doc: string; required: boolean }
export interface Entry {
  name: string; title: string; category: string; shelf: string;
  description: string; keyboard: string; uses: string[]; props: Prop[];
}
export const VERSION: string = catalog.version;
export const CATEGORIES = catalog.categories as Record<string, string>;
export const ALL = catalog.components as Entry[];
export const CURRENT = ALL.filter((c) => c.shelf !== "classic");
export const CLASSIC = ALL.filter((c) => c.shelf === "classic");
export const REPO = "https://github.com/Edwson/ReactOmega";
export const itemUrl = (name: string) => `https://cdn.jsdelivr.net/gh/Edwson/ReactOmega@main/public/r/${name}.json`;
