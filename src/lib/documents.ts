import { supabase } from "@/integrations/supabase/client";
import {
  getFileBasicsError,
  getFileSignatureError,
  getUploadCategory,
  type UploadCategory,
} from "@/lib/upload-validation";

export type DocStatus = "received" | "pending" | "verified" | "rejected";

export interface DocumentRow {
  id: string;
  user_id: string;
  application_id: string | null;
  name: string;
  storage_path: string;
  size_bytes: number;
  mime_type: string | null;
  status: string;
  staff_note: string | null;
  created_at: string;
  updated_at: string;
}

const BUCKET = "documents";

export async function uploadDocument(
  file: File,
  applicationId?: string,
  category: UploadCategory = "other-visa-document",
) {
  const basicsError = getFileBasicsError(file, category);
  if (basicsError) throw new Error(basicsError);

  const signatureError = await getFileSignatureError(file, category);
  if (signatureError) throw new Error(signatureError);

  const form = new FormData();
  form.append("file", file, file.name);
  form.append("category", category);
  if (applicationId) form.append("applicationId", applicationId);

  const { data, error } = await supabase.functions.invoke("upload-document", { body: form });
  if (error) {
    if (error.context instanceof Response) {
      const body = await error.context.clone().json().catch(() => null) as { error?: string } | null;
      if (body?.error) throw new Error(body.error);
    }
    throw error;
  }
  if (!data) throw new Error("The upload completed without a document record.");
  return data as DocumentRow;
}

export async function listMyDocuments() {
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as DocumentRow[];
}

export async function deleteDocument(doc: DocumentRow) {
  await supabase.storage.from(BUCKET).remove([doc.storage_path]);
  const { error } = await supabase.from("documents").delete().eq("id", doc.id);
  if (error) throw error;
}

export async function getDocumentSignedUrl(path: string, expiresIn = 60) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

export async function downloadDocument(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error) throw error;
  if (!data) throw new Error("The document could not be downloaded.");
  return data;
}

export async function updateDocumentStatus(id: string, status: DocStatus, note?: string) {
  const { error } = await supabase
    .from("documents")
    .update({ status, staff_note: note ?? null })
    .eq("id", id);
  if (error) throw error;
}

// Staff/Admin: all documents belonging to an applicant (RLS allows staff/admin)
export async function listDocumentsForApplicant(userId: string) {
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as DocumentRow[];
}
