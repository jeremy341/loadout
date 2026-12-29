import type { ComponentType } from "react";
import BuilderScreen from "./builder";
import CommunityScreen from "./community";
import CustomOrderScreen from "./custom-order";
import CustomOrdersScreen from "./custom-orders";
import EventsScreen from "./events";
import ExpeditionScreen from "./expedition";
import ExpeditionsScreen from "./expeditions";
import ExploreScreen from "./explore";
import JournalEditScreen from "./journal-edit";
import JournalEntryScreen from "./journal-entry";
import JournalNewScreen from "./journal-new";
import LeaderboardScreen from "./leaderboard";
import LedgerScreen from "./ledger";
import MissingPageScreen from "./missing-page";
import NewProjectScreen from "./new-project";
import OrderScreen from "./order";
import OrdersScreen from "./orders";
import ProfileScreen, { ProfileActivityScreen, ProfileToolbeltScreen } from "./profile";
import ProjectScreen from "./project";
import ProjectEditScreen from "./project-edit";
import ProjectsScreen from "./projects";
import PublicProjectScreen from "./public-project";
import ReferralsScreen from "./referrals";
import SettingsScreen, { SettingsDisplayScreen, SettingsPrivacyScreen, SettingsApiScreen } from "./settings";
import ShipScreen from "./ship";
import ShopScreen from "./shop";
import ShopItemScreen from "./shop-item";
import SidebarFloatingScreen, { SidebarEdgeScreen, SidebarOpenScreen, SidebarOrbitScreen } from "./sidebar";
import TrackScreen from "./track";
import WishlistScreen from "./wishlist";

export const SCREENS: Record<string, ComponentType> = {
  projects: ProjectsScreen,
  project: ProjectScreen,
  "project-edit": ProjectEditScreen,
  "journal-new": JournalNewScreen,
  "journal-edit": JournalEditScreen,
  "journal-entry": JournalEntryScreen,
  "public-project": PublicProjectScreen,
  ship: ShipScreen,
  "new-project": NewProjectScreen,
  explore: ExploreScreen,
  community: CommunityScreen,
  events: EventsScreen,
  leaderboard: LeaderboardScreen,
  builder: BuilderScreen,
  shop: ShopScreen,
  "shop-item": ShopItemScreen,
  expeditions: ExpeditionsScreen,
  expedition: ExpeditionScreen,
  orders: OrdersScreen,
  order: OrderScreen,
  wishlist: WishlistScreen,
  "custom-orders": CustomOrdersScreen,
  "custom-order": CustomOrderScreen,
  ledger: LedgerScreen,
  profile: ProfileScreen,
  "profile-activity": ProfileActivityScreen,
  "profile-toolbelt": ProfileToolbeltScreen,
  settings: SettingsScreen,
  "settings-display": SettingsDisplayScreen,
  "settings-privacy": SettingsPrivacyScreen,
  "settings-api": SettingsApiScreen,
  referrals: ReferralsScreen,
  track: TrackScreen,
  "sidebar-a": SidebarFloatingScreen,
  "sidebar-b": SidebarEdgeScreen,
  "sidebar-c": SidebarOrbitScreen,
  "sidebar-d": SidebarOpenScreen,
  "missing-page": MissingPageScreen,
};
