export type Project = {
  slug: string;
  title: string;
  description: string;
  team: string[];
  logo?: string;
  images: string[];
  youtube?: string;
  link?: string;
  duration: number;
};

export type Manifest = { version: string; projects: Project[] };
