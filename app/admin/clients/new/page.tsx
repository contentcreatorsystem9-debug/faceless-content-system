import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-page";
import { QuickClientForm } from "@/components/admin/quick-client-form";
import { BrandForm } from "@/components/onboarding/brand-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClientAndSendForm, createManagedBrand } from "./actions";

export default function NewClientPage() {
  return (
    <AdminPage title="New client" description="Send the brand form to the client, or fill it in yourself on a call.">
      <p className="text-sm">
        <Link href="/admin/clients" className="text-muted-foreground hover:underline">
          ← All clients
        </Link>
      </p>
      <Card>
        <CardHeader>
          <CardTitle>Send the form to the client</CardTitle>
          <p className="text-muted-foreground text-sm">
            The client gets an invite email, opens their dashboard and answers the brand questions themselves. You get an email when they are done, with a
            profile draft ready to check.
          </p>
        </CardHeader>
        <CardContent>
          <QuickClientForm action={createClientAndSendForm} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Or fill it in yourself</CardTitle>
          <p className="text-muted-foreground text-sm">About 10 minutes with the client on a call. Invite them afterwards from the client page.</p>
        </CardHeader>
        <CardContent>
          <BrandForm action={createManagedBrand} submitLabel="Save client" />
        </CardContent>
      </Card>
    </AdminPage>
  );
}
