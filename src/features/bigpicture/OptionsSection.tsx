import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Gamepad2, MousePointer2, RotateCcw } from "lucide-react";
import { useAmbient } from "../../lib/ambient/AmbientProvider";
import { buttonFor, buttonName, DEFAULT_CONTROLLER, onRawButton, type PadAction } from "../../lib/gamepad";
import { PadGlyph } from "../../components/InputGlyph";
import { usePreferences } from "../../lib/preferences";
import { CONTROLLER_ACTIONS } from "../settings/ControllerSettings";
import { drawing, icon, logo, type Cell } from "./gl/glyphs";
import { padCells, PAD_SIZE, type PadKind } from "./gl/pad";
import { Button, Choice, Page, Panel, Stepper, Tabs, useController, useGo, useSection, useTold } from "./kit";
import { allowSounds, bpSound } from "./sounds";
import { Blocks } from "./Stage";

/** Big Picture's own options (D-390): how one moves around it, its sounds and its start, and the controller. */
export function OptionsSection({ screen }: { screen: "options" | "controller" }) {
  const go = useGo();
  useSection("options");
  return (
    <>
      <Tabs
        tabs={[
          { key: "options", name: "Big Picture" },
          { key: "controller", name: "Controller" },
        ]}
        current={screen}
        onChoose={(key, how) => go({ screen: key as "options" | "controller" }, how, true)}
      />
      {screen === "options" ? <BigPictureOptions /> : <ControllerOptions />}
    </>
  );
}

const ON_OFF = [
  { value: true, name: "On" },
  { value: false, name: "Off" },
];

// ------------------------------------------------------------------ Big Picture

const POINTER = ["#..........", "##.........", "###........", "####.......", "#####......", "######.....", "#######....", "########...", "#########..", "######.....", "##.###.....", "#...###....", ".....##...."];
const SPEAKER = ["......##.......", ".....###...#...", "....####....#..", "#######..#..##.", "#######...#..#.", "#######...#..#.", "#######...#..#.", "#######..#..##.", "....####....#..", ".....###...#...", "......##......."];
const deep = (rows: string[]): Cell[] => [-1, 0, 1].flatMap((z) => drawing(rows, { "#": {} }).map((cell) => ({ ...cell, z })));
/** What each option is about, in cubes: the same ones, going from one shape into the next. */
const ABOUT: Record<string, () => Cell[]> = {
  move: () => icon("arcade", 3),
  cursor: () => deep(POINTER),
  music: () => icon("music", 3),
  sounds: () => deep(SPEAKER),
  start: () => logo(),
};

function BigPictureOptions() {
  const { preferences, update } = usePreferences();
  const ambient = useAmbient();
  const { navigation, cursorSpeed, intro } = preferences.bigPicture;
  const set = (patch: Partial<typeof preferences.bigPicture>) => update((p) => ({ bigPicture: { ...p.bigPicture, ...patch } }));
  const told = useTold()?.note ?? "move";
  const about = told === "move" && navigation === "cursor" ? "cursor" : ABOUT[told] ? told : "move";
  const cells = useMemo(() => ABOUT[about](), [about]);
  return (
    <Page className="bp-options">
      <div>
        <Panel title="Moving around">
          <Choice
            about="move"
            autofocus
            label="Move around with"
            hint="Selection goes from one thing to the next. Cursor moves a pointer with the left stick, as a mouse does."
            value={navigation}
            options={[
              { value: "focus", name: "Selection", icon: <Gamepad2 /> },
              { value: "cursor", name: "Cursor", icon: <MousePointer2 /> },
            ]}
            onChoose={(value) => set({ navigation: value })}
          />
          {navigation === "cursor" && (
            <Choice
              about="cursor"
              label="Cursor speed"
              value={cursorSpeed}
              options={[
                { value: 600, name: "Slow" },
                { value: 1000, name: "Normal" },
                { value: 1500, name: "Fast" },
              ]}
              onChoose={(value) => set({ cursorSpeed: value })}
            />
          )}
        </Panel>
        <Panel title="Sound">
          <Choice
            about="music"
            label={ambient.inGame ? "Music while you play" : "Menu music"}
            hint={ambient.inGame ? "A game is open, so the menu's music is silent unless you turn it on." : "What plays as you look around. Which one is chosen in Settings › Sound, in the regular app."}
            value={ambient.musicOn}
            options={ON_OFF}
            onChoose={ambient.toggleMusic}
          />
          <Choice about="sounds" label="Sound effects" hint="As you move, open something and go back." value={preferences.interfaceSounds} options={ON_OFF} onChoose={(interfaceSounds) => { update({ interfaceSounds }); allowSounds(interfaceSounds); bpSound("on"); }} />
        </Panel>
        <Panel title="Starting">
          <Choice about="start" label="Startup animation" hint="Cubes come together into the Digitify logo as Big Picture opens." value={intro} options={ON_OFF} onChoose={(value) => set({ intro: value })} />
        </Panel>
        <p className="bp-fine">Digitify's look, its library and everything else have their settings in the regular app.</p>
      </div>
      <Blocks spec={{ id: `about:${about}`, cells, across: 18, down: 18, tilt: 0.16, swing: 0.55, pale: 0.35, glow: 0.14 }} className="bp-about" />
    </Page>
  );
}

// ------------------------------------------------------------------ the controller

interface Pad {
  index: number;
  id: string;
  kind: PadKind;
  buttons: number[];
  axes: number[];
}
const readPads = (): Pad[] =>
  [...(navigator.getGamepads?.() ?? [])]
    .filter((pad): pad is Gamepad => !!pad && pad.connected)
    .map((pad) => ({
      index: pad.index,
      id: pad.id,
      kind: /054c|playstation|dualsense|dualshock|wireless controller/i.test(pad.id) ? "playstation" : "xbox",
      buttons: pad.buttons.map((button) => Math.round((button.pressed ? Math.max(button.value, 0.6) : button.value) * 100) / 100),
      axes: [0, 1, 2, 3].map((i) => Math.round((pad.axes[i] ?? 0) * 100) / 100),
    }));

/** The controllers connected, and what each is sending. */
function usePads(): Pad[] {
  const [pads, setPads] = useState(readPads);
  useEffect(() => {
    let frame = 0;
    let last = "";
    const look = () => {
      const now = readPads();
      const id = JSON.stringify(now);
      if (id !== last) {
        last = id;
        setPads(now);
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, []);
  return pads;
}

/** Settings › Controller, made for the controller itself (D-184): a look at what it sends, and everything it does. */
function ControllerOptions() {
  const { preferences, update } = usePreferences();
  const c = preferences.controller;
  const set = (patch: Partial<typeof c>) => update((p) => ({ controller: { ...p.controller, ...patch } }));
  const names = c.glyphs === "auto" ? undefined : c.glyphs;
  const { family } = useController();
  const [choosing, setChoosing] = useState<PadAction | null>(null);

  // The next button pressed takes the action; none within six seconds leaves it as it was.
  useEffect(() => {
    if (!choosing) return;
    const off = onRawButton((index) => {
      set({ remap: { ...c.remap, [choosing]: index } });
      setChoosing(null);
    });
    const timer = window.setTimeout(() => setChoosing(null), 6000);
    return () => {
      off();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choosing]);

  return (
    <Page className="bp-controller">
      <PadTest listens={c.pad} onListen={(pad) => set({ pad })} back={buttonFor("back", c) ?? 1} names={names} />
      <Panel title="Buttons">
        <Choice
          label="Swap confirm and back"
          hint="Select with B (or ○) and go back with A (or ✕), as on Nintendo-style controllers."
          value={c.swapConfirm}
          options={[
            { value: true, name: "Swapped", icon: <ArrowLeftRight /> },
            { value: false, name: "Usual" },
          ]}
          onChoose={(swapConfirm) => set({ swapConfirm })}
        />
        <Choice label="Home button opens Big Picture" hint="The Xbox or PS button (or Start and Select together), from anywhere in Digitify." value={c.homeOpensBigPicture} options={ON_OFF} onChoose={(homeOpensBigPicture) => set({ homeOpensBigPicture })} />
        <Choice
          label="Button names"
          hint="Those of the controller in use, or always Xbox's or PlayStation's."
          value={c.glyphs}
          options={[
            { value: "auto", name: "Controller in use" },
            { value: "xbox", name: "Xbox" },
            { value: "playstation", name: "PlayStation" },
          ]}
          onChoose={(glyphs) => set({ glyphs })}
        />
      </Panel>
      <Panel title="Each action's button">
        <p className="bp-panel-note">Choose an action, then press the button you want for it. Nothing for six seconds leaves it as it was.</p>
        <div className="bp-pad-actions">
          {CONTROLLER_ACTIONS.map(([action, label]) => {
            const index = buttonFor(action, c);
            return (
              <Button key={action} on={choosing === action} label={`${label}: ${buttonName(index, names)}`} onPress={() => setChoosing(action)}>
                <span>{label}</span>
                {choosing === action ? <b>Press a button…</b> : <PadGlyph index={index} family={family} />}
              </Button>
            );
          })}
        </div>
        <div className="bp-actions">
          <Button icon={<RotateCcw />} disabled={Object.keys(c.remap).length === 0} onPress={() => set({ remap: {} })}>
            Usual buttons
          </Button>
        </div>
      </Panel>
      <Panel title="Sticks">
        <Stepper label="Dead zone" hint="How far a stick moves before it counts. Raise it if the selection drifts by itself." value={c.deadZone} shown={`${Math.round(c.deadZone * 100)}%`} low={0.05} high={0.5} step={0.01} onChange={(deadZone) => set({ deadZone })} />
        <Stepper label="Scrolling speed" hint="How fast the right stick scrolls lists and pages." value={c.scrollSpeed} shown={`${c.scrollSpeed.toFixed(2)}×`} low={0.25} high={3} step={0.25} onChange={(scrollSpeed) => set({ scrollSpeed })} />
        <Choice label="Invert scrolling" hint="Pushing the right stick up scrolls down, and the other way around." value={c.invertScroll} options={ON_OFF} onChoose={(invertScroll) => set({ invertScroll })} />
        <Choice label="Left stick moves the selection" hint="As the D-pad does. Off, only the D-pad moves it." value={c.stickMoves} options={ON_OFF} onChoose={(stickMoves) => set({ stickMoves })} />
        <div className="bp-actions">
          <Button icon={<RotateCcw />} onPress={() => set({ ...DEFAULT_CONTROLLER, pad: c.pad, homeOpensBigPicture: c.homeOpensBigPicture })}>
            Back to how they were
          </Button>
        </div>
      </Panel>
    </Page>
  );
}

/** A stick's or a trigger's figure, always as wide, its sign shown. */
const signed = (value: number) => `${value < -0.004 ? "\u2212" : "+"}${Math.abs(value).toFixed(2)}`;

/** Each controller as it is this moment (D-183), drawn in cubes: what's pressed lights up, the sticks lean. */
function PadTest({ listens, onListen, back, names }: { listens: string | null; onListen: (pad: string | null) => void; back: number; names?: "xbox" | "playstation" }) {
  const pads = usePads();
  const [testing, setTesting] = useState(false);
  // While it's tested its buttons do nothing else, or trying LB would change the tab and B leave: until B is held, or it's let be.
  useEffect(() => {
    if (!testing) return;
    const off = onRawButton(() => {});
    let frame = 0;
    let since = 0;
    let quiet = performance.now();
    const look = (now: number) => {
      const all = readPads();
      since = all.some((pad) => pad.buttons[back] > 0.5) ? since || now : 0;
      if (all.some((pad) => pad.buttons.some((value) => value > 0.1) || pad.axes.some((value) => Math.abs(value) > 0.35))) quiet = now;
      if ((since && now - since > 900) || now - quiet > 12_000 || !all.length) return setTesting(false);
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [testing, back]);
  const none: Pad = { index: -1, id: "", kind: names ?? "xbox", buttons: [], axes: [0, 0, 0, 0] };
  const short = (pad: Pad) => pad.id.replace(/\s*\(.*$/, "");
  return (
    <Panel title="Controller test" select={!pads.length} autofocus={!pads.length}>
      {(pads.length ? pads : [none]).map((pad) => {
        const there = pad.index >= 0;
        const name = (i: number) => buttonName(i, names ?? pad.kind);
        return (
          <div key={pad.index} className={`bp-pad-test${there && listens && listens !== pad.id ? " ignored" : ""}`}>
            <Blocks
              spec={{ id: `pad:${pad.kind}:${pad.buttons.join()}:${pad.axes.join()}`, cells: padCells(pad.kind, there ? pad : null), across: PAD_SIZE[0], down: PAD_SIZE[1], tilt: -0.3, glow: 0.05, size: 0.485, live: true }}
              label={there ? short(pad) : "No controller"}
              className="bp-pad-drawing"
            />
            <div className="bp-pad-says">
              {there ? (
                <>
                  <strong>{short(pad)}</strong>
                  {listens && listens !== pad.id && <p className="bp-panel-note">Big Picture doesn't listen to it.</p>}
                  <dl>
                    <dt>Left stick</dt>
                    <dd>
                      X {signed(pad.axes[0])} · Y {signed(pad.axes[1])}
                    </dd>
                    <dt>Right stick</dt>
                    <dd>
                      X {signed(pad.axes[2])} · Y {signed(pad.axes[3])}
                    </dd>
                    <dt>{name(6)}</dt>
                    <dd>{Math.round((pad.buttons[6] ?? 0) * 100)}%</dd>
                    <dt>{name(7)}</dt>
                    <dd>{Math.round((pad.buttons[7] ?? 0) * 100)}%</dd>
                  </dl>
                  <p className="bp-pad-pressed">
                    {pad.buttons.map((value, i) => (
                      <span key={i} className={value > 0.5 ? "on" : undefined}>
                        <PadGlyph index={i} family={names ?? (pad.kind === "playstation" ? "playstation" : "xbox")} />
                      </span>
                    ))}
                  </p>
                </>
              ) : (
                <>
                  <strong>No controller connected</strong>
                  <p className="bp-panel-note">Connect one, wired or Bluetooth, and press a button.</p>
                </>
              )}
            </div>
          </div>
        );
      })}
      <div className="bp-actions">
        {pads.length > 0 && (
          <Button icon={<Gamepad2 />} autofocus on={testing} onPress={() => setTesting(true)}>
            {testing ? `Press anything. Hold ${buttonName(back, names ?? pads[0].kind)} to finish` : "Test its buttons"}
          </Button>
        )}
      </div>
      {pads.length > 1 && (
        <Choice label="Big Picture listens to" value={listens ?? ""} options={[{ value: "", name: "Any controller" }, ...pads.map((pad) => ({ value: pad.id, name: short(pad) }))]} onChoose={(id) => onListen(id || null)} />
      )}
    </Panel>
  );
}
