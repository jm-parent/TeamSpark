export type Project = {
  slug: string;
  title: string;
  description: string;
  team: string[];
  logo?: string;
  images: string[];
  video?: string;
  youtube?: string;
  link?: string;
  duration: number;
};

export type Manifest = { version: string; projects: Project[] };
