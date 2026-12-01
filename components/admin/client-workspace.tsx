import { ClientSwitcher } from "@/components/admin/client-switcher";
import { WorkspaceTabs, type WorkspaceTab } from "@/components/admin/workspace-tabs";
import { Card, CardContent } from "@/components/ui/card";
import { listBrands, type BrandListItem, type BrandRow } from "@/lib/brands";
import { createAdminClient } from "@/lib/supabase/admin";

/** Open client requests that need the team (approvals are only a record). 0 when it can't be read. */
async function openRequestCount(brandId: string): Promise<number> {
  try {
    const { count, error } = await createAdminClient()
      .from("client_feedback")
      .select("id", { count: "exact", head: true })
      .eq("brand_id", brandId)
      .eq("status", "open")
      .not("kind", "in", "(plan_approved,script_approved,profile_approved)");
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
}

export async function ClientWorkspace({ brand, children }: { brand: BrandRow; children: React.ReactNode }) {
  const [clients, openRequests] = await Promise.all([listBrands(), openRequestCount(brand.id)]);
  const tabs: WorkspaceTab[] = [
    { href: `/admin/clients/${brand.id}`, label: "Overview", exact: true },
    { href: `/admin/clients/${brand.id}/profile`, label: "Profile" },
    { href: `/admin/clients/${brand.id}/requests`, label: "Requests", badge: openRequests },
    { href: `/admin/clients/${brand.id}/plans`, label: "Content plans" },
    { href: `/admin/clients/${brand.id}/scripts`, label: "Scripts" },
    { href: `/admin/clients/${brand.id}/videos`, label: "Videos" },
    { href: `/admin/clients/${brand.id}/consent`, label: "Consent & twin" },
    { href: `/admin/clients/${brand.id}/qa`, label: "QA history" },
  ];

  return (
    <div className="space-y-5">
      <Card className="overflow-visible">
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Client workspace</p>
              <h1 className="mt-1 text-xl font-semibold">{brand.name}</h1>
            </div>
            <ClientSwitcher clients={clients} selectedId={brand.id} />
          </div>
          <WorkspaceTabs tabs={tabs} label={`${brand.name} workspace`} />
        </CardContent>
      </Card>
      {children}
    </div>
  );
}

export type ClientOption = Pick<BrandListItem, "id" | "name" | "niche">;
