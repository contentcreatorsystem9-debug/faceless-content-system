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

// Different people, one sample video each (Dec 2026). The business coach is Sir's own HeyGen twin;
// the other four are AI-made sample people, not real customers.
export const people: Scene[] = [
  { id: "p-doctor", label: "Doctor", long: "a doctor in her clinic", poster: "/images/person-doctor.jpg", video: "/videos/person-doctor.mp4", caption: ["three", "signs"] },
  { id: "p-realestate", label: "Real estate", long: "a real estate agent on a home tour", poster: "/images/person-realestate.jpg", video: "/videos/person-realestate.mp4", caption: ["quick", "tour"] },
  { id: "p-fitness", label: "Fitness coach", long: "a fitness coach in her gym", poster: "/images/person-fitness.jpg", video: "/videos/person-fitness.mp4", caption: ["ten", "minutes"] },
  { id: "p-chef", label: "Restaurant", long: "a chef in his restaurant kitchen", poster: "/images/person-chef.jpg", video: "/videos/person-chef.mp4", caption: ["six", "hours"] },
  { id: "p-coach", label: "Business coach", long: "a business coach in his office", poster: "/images/person-coach.jpg", video: "/videos/person-coach.mp4", caption: ["film", "once"] },
];

export const sceneById = (id: string): Scene => scenes.find((s) => s.id === id) ?? people.find((s) => s.id === id) ?? scenes[0]!;
