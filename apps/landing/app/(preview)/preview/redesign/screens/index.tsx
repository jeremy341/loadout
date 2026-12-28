import type { ComponentType } from "react";
import CreateCardScreen from "./create-card";
import CreatePickScreen from "./create-pick";
import CreateShaftScreen from "./create-shaft";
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
  "create-card": CreateCardScreen,
  "create-pick": CreatePickScreen,
  "create-shaft": CreateShaftScreen,
};
