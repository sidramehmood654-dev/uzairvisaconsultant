import { z } from "https://esm.sh/zod@3.23.8";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";
import { json, serviceClient } from "../_shared/guard.ts";
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_CATEGORIES,
  validateServerUpload,
} from "../_shared/upload-validation.ts";

const bodySchema = z.object({
  category: z.enum(UPLOAD_CATEGORIES),
  applicationId: z.string().uuid().optional(),
});

const categoryLabels: Record<(typeof UPLOAD_CATEGORIES)[number], string> = {
  "passport-copy": "Passport copy",
  "applicant-photo": "Applicant photo",
  "bank-statement": "Bank statement",
  "travel-insurance": "Travel insurance",
  "accommodation-booking": "Accommodation or booking",
  "admission-employment": "Admission or employment letter",
  "police-clearance": "Police clearance",
  "other-visa-document": "Other visa document",
};

class UploadRequestError extends Error {}

async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array> {
  if (!request.body) throw new UploadRequestError("The upload request is empty.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new UploadRequestError("The upload request is too large. Choose a file no larger than 10 MB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return json({ ok: true });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) return json({ error: "Sign in before uploading a document." }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } },
    );
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Your session could not be verified. Sign in again and retry." }, 401);

    const contentType = request.headers.get("Content-Type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
      return json({ error: "Choose a document file to upload." }, 400);
    }

    const requestBody = await readLimitedBody(request, MAX_UPLOAD_BYTES + 128 * 1024);
    let form: FormData;
    try {
      form = await new Response(requestBody, { headers: { "Content-Type": contentType } }).formData();
    } catch {
      return json({ error: "The upload could not be read. Choose a valid document and try again." }, 400);
    }

    const parsed = bodySchema.safeParse({
      category: form.get("category"),
      applicationId: form.get("applicationId") || undefined,
    });
    if (!parsed.success) {
      return json({ error: "Choose a valid document type before uploading." }, 400);
    }

    const files = form.getAll("file");
    if (files.length !== 1 || !(files[0] instanceof File)) {
      return json({ error: "Upload exactly one file at a time." }, 400);
    }
    const file = files[0];
    if (file.size > MAX_UPLOAD_BYTES) {
      return json({ error: "This file is larger than 10 MB. Choose a smaller file." }, 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateServerUpload({
      category: parsed.data.category,
      fileName: file.name,
      contentType: file.type,
      size: file.size,
      bytes,
    });
    if (!validation.valid) return json({ error: validation.error }, 400);

    const supabase = serviceClient();
    if (parsed.data.applicationId) {
      const { data: application, error } = await supabase
        .from("visa_applications")
        .select("id")
        .eq("id", parsed.data.applicationId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (error || !application) {
        return json({ error: "That application could not be found for your account." }, 403);
      }
    }

    const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(0, 120) || "upload";
    const path = `${user.id}/${crypto.randomUUID()}_${safeName}`;
    const { error: storageError } = await supabase.storage
      .from("documents")
      .upload(path, file, { contentType: validation.mimeType, upsert: false });
    if (storageError) {
      console.error("Document storage upload failed", storageError.message);
      return json({ error: "The file could not be stored. Please try again." }, 500);
    }

    const { data, error: insertError } = await supabase
      .from("documents")
      .insert({
        user_id: user.id,
        application_id: parsed.data.applicationId ?? null,
        name: `${categoryLabels[parsed.data.category]} — ${safeName}`,
        storage_path: path,
        size_bytes: file.size,
        mime_type: validation.mimeType,
        status: "received",
      })
      .select()
      .single();

    if (insertError) {
      await supabase.storage.from("documents").remove([path]);
      console.error("Document metadata insert failed", insertError.message);
      return json({ error: "The file could not be saved to your documents. Please try again." }, 500);
    }

    return json(data);
  } catch (error) {
    if (error instanceof UploadRequestError) return json({ error: error.message }, 413);
    console.error("upload-document error", error);
    return json({ error: "The upload could not be completed. Please try again." }, 500);
  }
});