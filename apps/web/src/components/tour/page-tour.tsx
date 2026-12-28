"use client";
import { useEffect } from "react";
import { guideById, guidesFor, nextScreen, resumeStep, type GuideScreen } from "@rm/platform/guides";
import { Button, DropdownMenu, Icon } from "@/components/ui";
import { TOUR_PARAM } from "@/lib/guides";
import { setRunningTour, useOffered, useRunningTour } from "./tour-store";
import { TourTip } from "./tour-tip";

const TRIGGER = "inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 hover:border-stone-400 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 pointer-coarse:h-11 pointer-coarse:px-3.5";

// A floating card on a small screen (or a stacked POS) would sit on top of the buttons staff need, such as
// "ส่งออร์เดอร์", so there the offer is a "ใหม่" mark on the button instead.
const ROOMY_ONLY = "hidden [@media(min-width:1024px)_and_(min-height:600px)]:block";
const ROOMY_HIDDEN = "[@media(min-width:1024px)_and_(min-height:600px)]:hidden";

/**
 * The "วิธีใช้" button for a screen and the tour tips it starts. Put one in the screen's header and mark
 * the elements the guides point at with `data-tour`. Content lives in `@rm/platform/guides`.
 */
export function PageTour({ screen }: { screen: GuideScreen }) {
  const guides = guidesFor(screen);
  const running = useRunningTour();
  const [offered, markOffered] = useOffered(screen);

  // A link with ?tour=<id> (help center, search bar) starts that guide here; the address is then tidied.
  useEffect(() => {
    const url = new URL(window.location.href);
    const asked = url.searchParams.get(TOUR_PARAM);
    if (!asked) return;
    url.searchParams.delete(TOUR_PARAM);
    window.history.replaceState(window.history.state, "", url);
    if (guideById(asked)) {
      setRunningTour({ id: asked, step: 0 });
      markOffered();
    }
  }, [markOffered]);

  const guide = running ? guideById(running.id) : undefined;
  const step = guide && running ? resumeStep(guide, running.step, screen, running.leaving) : undefined;

  // Arrived at the next screen: from here on, going back to the last one carries on from there.
  const arrived = running?.leaving && step !== undefined ? running.id : undefined;
  useEffect(() => {
    if (arrived && step !== undefined) setRunningTour({ id: arrived, step });
  }, [arrived, step]);

  if (guides.length === 0) return null;

  const start = (id: string) => {
    markOffered();
    setRunningTour({ id, step: 0 });
  };
  const back = guide && step !== undefined && step > 0 && guide.steps[step - 1]!.screen === screen ? step - 1 : undefined;

  return (
    <>
      <DropdownMenu label="วิธีใช้หน้านี้" triggerClassName={TRIGGER}
        trigger={<><Icon name="info" size={16} />วิธีใช้{!offered && <span className={`rounded bg-brand-100 px-1.5 text-xs font-semibold text-brand-800 ${ROOMY_HIDDEN}`}>ใหม่</span>}</>}
        items={[{ kind: "label", label: "ดูทีละขั้นบนหน้าจอ" }, ...guides.map((g) => ({ label: g.title, onSelect: () => start(g.id) }))]} />

      {guide && step !== undefined ? (
        <TourTip key={`${guide.id}:${step}`} guide={guide} step={step} screen={screen}
          onBack={back === undefined ? undefined : () => setRunningTour({ id: guide.id, step: back })}
          onNext={() => setRunningTour(step + 1 < guide.steps.length ? { id: guide.id, step: step + 1, leaving: nextScreen(guide, step) !== undefined } : null)}
          onClose={() => setRunningTour(null)} />
      ) : !offered && (
        <div role="status" className={`fixed bottom-4 left-4 z-[55] w-88 animate-pop-in rounded-xl border border-stone-200 bg-white p-4 shadow-modal ${ROOMY_ONLY}`}>
          <p className="font-semibold">ใหม่: ดูวิธีใช้หน้านี้ทีละขั้น</p>
          <p className="mt-1 text-sm text-stone-600">{guides[0]!.summary} เปิดดูอีกครั้งได้ทุกเมื่อจากปุ่ม “วิธีใช้”</p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={markOffered}>ไม่ต้อง</Button>
            <Button size="sm" onClick={() => start(guides[0]!.id)}>ดูเลย</Button>
          </div>
        </div>
      )}
    </>
  );
}
