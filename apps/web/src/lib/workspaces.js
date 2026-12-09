import { Boxes, Printer, ShoppingBag, ShieldCheck } from "lucide-react";

export const marketplaceWorkspaces = [
  { role: "BUYER", label: "Buyer", path: "/buyer", icon: ShoppingBag,
    description: "Explore models, compare quotes and track your orders." },
  { role: "DESIGNER", label: "Designer", path: "/designer", icon: Boxes,
    description: "Publish designs, manage royalties and view sales history." },
  { role: "PRINTER_OWNER", label: "Printer Owner", path: "/printer", icon: Printer,
    description: "Configure your printer, submit verification and manage manufacturing jobs." },
];

const adminWorkspace = { role: "ADMIN", label: "Admin", path: "/admin", icon: ShieldCheck };

export function enabledWorkspaces(user) {
  if (user.roles.includes("ADMIN")) return [adminWorkspace];
  return marketplaceWorkspaces.filter(workspace => user.roles.includes(workspace.role));
}

export function workspaceContains(workspace, path) {
  return typeof path === "string" && !path.includes("\\") && path.startsWith(workspace.path) &&
    ["/", "?", "#", undefined].includes(path[workspace.path.length]);
}

export function signInDestination(user, requestedPath) {
  const workspaces = enabledWorkspaces(user);
  if (workspaces.length > 1) return "/workspaces";
  const [workspace] = workspaces;
  if (!workspace) return "/workspaces";
  return workspaceContains(workspace, requestedPath) ? requestedPath : workspace.path;
}
