import { Box, Disc3, House, LogOut, Music2, Play, Settings2, VolumeX } from "lucide-react";
import { useAmbient } from "../../lib/ambient/AmbientProvider";
import { stage } from "./gl/stage";
import { Button, Layer, useGo } from "./kit";
import { bpSound } from "./sounds";

/** The menu on Start or the Xbox / PS button, over any screen (D-390): on with it, the cube, Home (D-400), the discs (D-406), the menu's music, the options, and leaving. */
export function QuickMenu({ inMenu, atHome, atDiscs, onClose, onLeave }: { inMenu: boolean; atHome: boolean; atDiscs: boolean; onClose: () => void; onLeave: () => void }) {
  const go = useGo();
  const ambient = useAmbient();
  const open = (screen: "home" | "options" | "library", scope?: string) => {
    onClose();
    if (inMenu) stage.cube.enter();
    go({ screen, scope }, inMenu ? "cube" : "deeper");
  };
  return (
    <Layer label="Menu" className="bp-menu" onClose={onClose}>
      <h2>Menu</h2>
      <Button
        autofocus
        icon={<Play />}
        ownSound
        onPress={() => {
          bpSound("close");
          onClose();
        }}
      >
        Resume
      </Button>
      {!inMenu && (
        <Button
          icon={<Box />}
          onPress={() => {
            onClose();
            go({}, "cube");
          }}
        >
          Back to the cube
        </Button>
      )}
      {!atHome && (
        <Button icon={<House />} onPress={() => open("home")}>
          Home
        </Button>
      )}
      {!atDiscs && (
        <Button icon={<Disc3 />} onPress={() => open("library", "discs")}>
          Discs
        </Button>
      )}
      <Button icon={ambient.musicOn ? <Music2 /> : <VolumeX />} on={ambient.musicOn} toggle onPress={ambient.toggleMusic}>
        {`${ambient.inGame ? "Music while you play" : "Menu music"}: ${ambient.musicOn ? "On" : "Off"}`}
      </Button>
      <Button icon={<Settings2 />} onPress={() => open("options")}>
        Options
      </Button>
      <Button icon={<LogOut />} onPress={onLeave}>
        Exit Big Picture
      </Button>
    </Layer>
  );
}
