export function selectedGroupId(searchParams: Pick<URLSearchParams, "get">) {
  return searchParams.get("id") ?? "";
}

export function groupDetailHref(id: string) {
  return `/groups?id=${encodeURIComponent(id)}`;
}
