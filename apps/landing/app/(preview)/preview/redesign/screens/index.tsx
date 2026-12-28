import type { ComponentType } from "react";
import NewProjectScreen from "./new-project";
import ProjectScreen from "./project";
import ProjectsScreen from "./projects";
import ShipScreen from "./ship";
import ShopScreen from "./shop";

export const SCREENS: Record<string, ComponentType> = {
  projects: ProjectsScreen,
  project: ProjectScreen,
  ship: ShipScreen,
  "new-project": NewProjectScreen,
  shop: ShopScreen,
};
