import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFullName } from "@/lib/utils/format";
import type {
  Department,
  Employee,
  KnowledgeDocument,
  KnowledgeDocumentVersion,
} from "@/types/database.types";
import { knowledgeDocumentMatchesQuery } from "@/features/knowledge/access";
import { KnowledgeDocumentCard, KnowledgeSearch } from "@/features/knowledge/components/KnowledgeDocumentCard";
import { KnowledgeUploadForm } from "@/features/knowledge/components/KnowledgeUploadForm";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams?: { q?: string };
}) {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Documents & Knowledge</h1>
        <p className="text-sm text-muted-foreground">You do not have access to company documents.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Documents & Knowledge</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  const supabase = createClient();
  const canManage = hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_MANAGE);
  const canCreate = hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_CREATE);
  const query = searchParams?.q?.trim() ?? "";

  const { data: documentRows } = await supabase
    .from("knowledge_documents")
    .select("*")
    .eq("organization_id", organization.id)
    .order("updated_at", { ascending: false });
  const documents = ((documentRows as KnowledgeDocument[] | null) ?? []).filter((document) =>
    knowledgeDocumentMatchesQuery(document.title, document.category, query)
  );

  const documentIds = documents.map((document) => document.id);
  const { data: versionRows } = documentIds.length
    ? await supabase
        .from("knowledge_document_versions")
        .select("*")
        .in("document_id", documentIds)
        .order("version_number", { ascending: false })
    : { data: [] };
  const versions = (versionRows as KnowledgeDocumentVersion[] | null) ?? [];

  const { data: departmentRows } = await supabase
    .from("departments")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("status", "active")
    .order("name", { ascending: true });
  const departments = (departmentRows as Department[] | null) ?? [];

  const { data: employeeRows } = canManage
    ? await supabase.from("employees").select("*").eq("organization_id", organization.id)
    : { data: [] };
  const employees = (employeeRows as Employee[] | null) ?? [];

  const ownerName = (employeeId: string | null) => {
    if (!employeeId) return null;
    const row = employees.find((employee) => employee.id === employeeId);
    return row ? formatFullName(row.first_name, row.last_name) : null;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Documents & Knowledge</h1>
        <p className="text-sm text-muted-foreground">
          Company policies, handbooks, and authorized knowledge for {organization.name}.
        </p>
      </div>

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload a document</CardTitle>
            <CardDescription>Add a policy or handbook and choose who can open it.</CardDescription>
          </CardHeader>
          <CardContent>
            <KnowledgeUploadForm departments={departments} />
          </CardContent>
        </Card>
      )}

      <KnowledgeSearch defaultQuery={query} />

      <div className="space-y-3">
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {query ? "No documents match that search." : "No documents are available yet."}
          </p>
        ) : (
          documents.map((document) => {
            const documentVersions = versions.filter((version) => version.document_id === document.id);
            const visibleVersions = canManage
              ? documentVersions
              : documentVersions.filter((version) => version.id === document.current_version_id);
            return (
              <KnowledgeDocumentCard
                key={document.id}
                document={document}
                versions={visibleVersions}
                departmentName={departments.find((department) => department.id === document.department_id)?.name}
                ownerName={canManage ? ownerName(document.owner_employee_id) : null}
                canManage={canManage}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
