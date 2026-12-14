import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { AddCameraForm } from "@/components/monitor-my-system/AddCameraForm";
import { CameraPlayer } from "@/components/monitor-my-system/CameraPlayer";
import { routes } from "@/lib/constants/routes";
import { cameraTypes, streamPath, type Camera } from "@/lib/monitor-my-system/cameras";
import { loadCameras, mediaConfigured, monitorAdmin, readyStreams } from "@/lib/monitor-my-system/server";

export const dynamic = "force-dynamic";

export default async function MonitorMySystemPage({ searchParams }: { searchParams: Promise<{ camera?: string }> }) {
  const { admin, signedIn } = await monitorAdmin();
  if (!admin) redirect(signedIn ? routes.account : `${routes.login}?next=${encodeURIComponent(routes.adminMonitorMySystem)}`);

  const [inputs, registry, ready] = await Promise.all([
    searchParams,
    loadCameras().then(cameras => ({ cameras, error: false })).catch(() => ({ cameras: [] as Camera[], error: true })),
    readyStreams(),
  ]);
  const cameras = registry.cameras;
  const isLive = (camera: Camera) => ready?.has(streamPath(camera.id));
  const selected = cameras.find(camera => camera.id === inputs.camera) ?? cameras.find(isLive) ?? cameras[0];
  const sections = Map.groupBy(cameras, camera => camera.section);

  return <DashboardShell admin title="Monitor My System" subtitle="Live camera feeds by section">
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]">
      <div className="min-w-0 space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Live camera">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-950">{selected?.name ?? "Live view"}</h2>
              {selected ? <p className="mt-1 text-sm text-slate-600">{selected.section} · {cameraTypes[selected.source_type].label}</p> : null}
            </div>
            {selected ? <a href={`${routes.adminMonitorMySystem}?camera=${selected.id}`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-blue-800">Refresh status</a> : null}
          </div>
          {selected && isLive(selected) ? <CameraPlayer key={selected.id} cameraId={selected.id} name={selected.name} /> :
            <div className="grid aspect-video place-content-center rounded-xl bg-slate-950 px-6 text-center text-slate-100">
              <p className="font-semibold">{selected ? ready ? "Camera offline" : "Video service unavailable" : "Choose a camera to watch"}</p>
              <p className="mt-2 text-sm text-slate-300">{selected ? ready ? "Waiting for the camera or its relay to publish a stream." : "Refresh after the video service is running." : "Add a camera to get started."}</p>
            </div>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="Camera directory">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-950">Camera directory</h2>
            <p className="text-sm tabular-nums text-slate-600">{cameras.length} cameras{ready ? ` · ${cameras.filter(isLive).length} live` : ""}</p>
          </div>
          {registry.error ? <p className="mt-4 text-sm text-rose-800" role="alert">Camera registry unavailable.</p> : null}
          {!registry.error && !cameras.length ? <p className="mt-4 text-sm text-slate-600">No cameras registered yet.</p> : null}
          {Array.from(sections, ([section, list]) => <div key={section} className="mt-4">
            <h3 className="mb-2 font-semibold text-slate-800">{section}</h3>
            <ul className="grid gap-2 sm:grid-cols-2">{list.map(camera => <li key={camera.id} className="min-w-0">
              <a href={`${routes.adminMonitorMySystem}?camera=${camera.id}`} aria-current={selected?.id === camera.id ? "true" : undefined}
                className={`flex h-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm hover:border-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700 ${selected?.id === camera.id ? "border-blue-700 bg-blue-50" : "border-slate-200 bg-white"}`}>
                <span className="min-w-0"><span className="block break-words font-semibold text-slate-950">{camera.name}</span><span className="text-slate-600">{cameraTypes[camera.source_type].label}</span></span>
                <span className={`shrink-0 font-semibold ${isLive(camera) ? "text-emerald-800" : "text-slate-600"}`}>{isLive(camera) ? "Live" : ready ? "Offline" : "Unknown"}</span>
              </a>
            </li>)}</ul>
          </div>)}
        </section>
      </div>

      <AddCameraForm available={!registry.error && mediaConfigured()} />
    </div>
  </DashboardShell>;
}
