import { Box, Cast, Disc3, House, LogOut, Music2, PictureInPicture2, Play, Settings2, VolumeX } from "lucide-react";
import { useAmbient } from "../../lib/ambient/AmbientProvider";
import { isCasting, useCastStatus } from "../../lib/cast";
import { useFloatingMusic } from "../../lib/music/floating";
import { stage } from "./gl/stage";
import { Button, Layer, useGo } from "./kit";
import { bpSound } from "./sounds";

/** The menu on Start or the Xbox / PS button, over any screen (D-390): on with it, the cube, Home (D-400), the discs (D-406), what's cast to a TV (D-411), the menu's music, the floating player (D-409), the options, and leaving. */
export function QuickMenu({ inMenu, atHome, atDiscs, atCast, onClose, onLeave }: { inMenu: boolean; atHome: boolean; atDiscs: boolean; atCast: boolean; onClose: () => void; onLeave: () => void }) {
  const go = useGo();
  const ambient = useAmbient();
  const floating = useFloatingMusic();
  const cast = useCastStatus();
  const open = (screen: "home" | "options" | "library" | "cast", scope?: string) => {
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
      {cast && isCasting(cast) && !atCast && (
        <Button icon={<Cast />} onPress={() => open("cast")}>
          {`Casting to ${cast.device}`}
        </Button>
      )}
      <Button icon={ambient.musicOn ? <Music2 /> : <VolumeX />} on={ambient.musicOn} toggle onPress={ambient.toggleMusic}>
        {`${ambient.inGame ? "Music while you play" : "Menu music"}: ${ambient.musicOn ? "On" : "Off"}`}
      </Button>
      <Button icon={<PictureInPicture2 />} on={floating.undocked} toggle onPress={floating.toggleDocked}>
        {`Music player over games: ${floating.undocked ? "On" : "Off"}`}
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
