"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { routes } from "@/lib/constants/routes";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeCamera, type RegistrationState } from "@/lib/monitor-my-system/cameras";
import { keyHash, monitorAdmin, newPublishKey, publishDestination } from "@/lib/monitor-my-system/server";

export async function registerCamera(_state: RegistrationState, form: FormData): Promise<RegistrationState> {
  const { admin } = await monitorAdmin();
  if (!admin) return { error: "Only active administrators can register cameras." };

  let camera;
  try {
    camera = normalizeCamera(form);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Check the camera details." };
  }

  const id = randomUUID();
  const key = newPublishKey();
  const destination = publishDestination(id, key);
  if (!destination) return { error: "The media publish endpoint needs to be configured before adding cameras." };

  const { error } = await createSupabaseAdminClient().rpc("register_monitor_camera", {
    actor_id: admin.id,
    camera_id: id,
    camera_name: camera.name,
    camera_section: camera.section,
    camera_source: camera.source_type,
    camera_key_hash: keyHash(key),
  });

  if (error) {
    return { error: error.code === "23505" ? "That camera name already exists in this section." : "Unable to register the camera." };
  }
  revalidatePath(routes.adminMonitorMySystem);
  return { pairing: { cameraId: id, destination } };
}
