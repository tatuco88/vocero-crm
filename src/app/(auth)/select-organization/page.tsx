import { OrganizationSelection } from "@/components/organization-selection";

export default async function SelectOrganizationPage({
  searchParams,
}: {
  searchParams: Promise<{ suspended?: string }>;
}) {
  const { suspended } = await searchParams;
  return <OrganizationSelection suspended={suspended === "1"} />;
}
