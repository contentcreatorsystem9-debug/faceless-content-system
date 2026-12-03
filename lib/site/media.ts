const studioImg = "/images/twin-studio.jpg";
const villaImg = "/images/twin-villa.jpg";
const rooftopImg = "/images/twin-rooftop.jpg";
const yachtImg = "/images/twin-yacht.jpg";
const streetImg = "/images/twin-street.jpg";
const showhomeImg = "/images/twin-showhome.jpg";
const gymImg = "/images/twin-gym.jpg";
const doctorImg = "/images/twin-doctor.jpg";
const livingImg = "/images/twin-livingroom.jpg";
const studioVid = { url: "/videos/video-studio.mp4" };
const villaVid = { url: "/videos/video-villa.mp4" };
const rooftopVid = { url: "/videos/video-rooftop.mp4" };
const yachtVid = { url: "/videos/video-yacht.mp4" };
const doctorVid = { url: "/videos/video-doctor.mp4" };

export type Scene = {
  id: string;
  label: string;
  long: string;
  poster: string;
  video?: string;
  caption: [string, string];
};

export const scenes: Scene[] = [
  { id: "studio", label: "Studio", long: "Bright home studio", poster: studioImg, video: studioVid.url, caption: ["one", "short"] },
  { id: "villa", label: "Villa", long: "Villa pool terrace", poster: villaImg, video: villaVid.url, caption: ["has", "range"] },
  { id: "rooftop", label: "Rooftop", long: "Rooftop lounge", poster: rooftopImg, video: rooftopVid.url, caption: ["twin", "goes"] },
  { id: "yacht", label: "Yacht", long: "Yacht deck", poster: yachtImg, video: yachtVid.url, caption: ["no", "boat"] },
  { id: "street", label: "Street", long: "City street", poster: streetImg, caption: ["it", "my"] },
  { id: "showhome", label: "Show home", long: "Luxury show home", poster: showhomeImg, caption: ["with", "clients"] },
  { id: "gym", label: "Gym", long: "Neighbourhood gym", poster: gymImg, caption: ["didn't", "film"] },
  { id: "living", label: "Living room", long: "Cozy living room", poster: livingImg, caption: ["I", "approved"] },
  { id: "clinic", label: "Clinic", long: "Clinic corridor", poster: doctorImg, video: doctorVid.url, caption: ["doesn't", "need"] },
];

export const sceneById = (id: string): Scene => scenes.find((s) => s.id === id) ?? scenes[0]!;
