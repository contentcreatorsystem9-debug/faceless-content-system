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

// The same five sample people as "Finished videos" below, before any editing (owner, 11 Dec 2026):
// the plain AI twin clip, on the video wall. Muted copies; AI-made people, not clients.
export const rawSamples: Scene[] = [
  { id: "r-finance", label: "Financial advisor", long: "a financial advisor at his desk", poster: "/images/raw-finance.jpg", video: "/videos/raw-finance.mp4", caption: ["", ""] },
  { id: "r-lawyer", label: "Lawyer", long: "a lawyer in her office", poster: "/images/raw-lawyer.jpg", video: "/videos/raw-lawyer.mp4", caption: ["", ""] },
  { id: "r-trainer", label: "Fitness trainer", long: "a fitness trainer in the gym", poster: "/images/raw-trainer.jpg", video: "/videos/raw-trainer.mp4", caption: ["", ""] },
  { id: "r-realestate", label: "Real estate agent", long: "a real estate agent in a home", poster: "/images/raw-realestate.jpg", video: "/videos/raw-realestate.mp4", caption: ["", ""] },
  { id: "r-doctor", label: "Doctor", long: "a doctor in his clinic", poster: "/images/raw-doctor.jpg", video: "/videos/raw-doctor.mp4", caption: ["", ""] },
];

// Finished videos (11 Dec 2026): the five sample people above-style clips (AI-made, not clients),
// (plus the business coach: Sir's Airbnb video, our 2 Dec edit, voice faded out after "sambhal li" so it ends on a full sentence, end card kept) edited by our own engine, each on its own template: captions, stock clips, music, end card.
export type EditedSample = Scene & { look: string; language: string; /** The clip has no sound (no sound button). */ silent?: boolean };
export const editedSamples: EditedSample[] = [
  // The Studio Pop template's own preview (owner, 19 Dec 2026: "jo video template mein hai wohi laga do"): 246 KB, no sound.
  { id: "e-studio-pop", label: "Business coach", long: "a business coach on the Studio Pop look", look: "Studio Pop", language: "Preview", poster: "/templates/studio_pop.jpg", video: "/templates/studio_pop.mp4", caption: ["", ""], silent: true },
  { id: "e-coach", label: "Business coach", long: "a business coach (one of our own team) telling the Airbnb story", look: "Classic", language: "Roman Urdu", poster: "/images/edited-coach.jpg", video: "/videos/edited-coach.mp4", caption: ["", ""] },
  { id: "e-realestate", label: "Real estate agent", long: "a real estate agent", look: "Luxury Gold", language: "English", poster: "/images/edited-realestate.jpg", video: "/videos/edited-realestate.mp4", caption: ["", ""] },
  { id: "e-lawyer", label: "Lawyer", long: "a lawyer", look: "Split Story", language: "English", poster: "/images/edited-lawyer.jpg", video: "/videos/edited-lawyer.mp4", caption: ["", ""] },
  { id: "e-trainer", label: "Fitness trainer", long: "a fitness trainer", look: "Bold Pop", language: "Roman Urdu", poster: "/images/edited-trainer.jpg", video: "/videos/edited-trainer.mp4", caption: ["", ""] },
  { id: "e-doctor", label: "Doctor", long: "a doctor", look: "Clean Minimal", language: "Roman Urdu", poster: "/images/edited-doctor.jpg", video: "/videos/edited-doctor.mp4", caption: ["", ""] },
  { id: "e-finance", label: "Financial advisor", long: "a financial advisor", look: "Neon Documentary", language: "English", poster: "/images/edited-finance.jpg", video: "/videos/edited-finance.mp4", caption: ["", ""] },
];

export const sceneById = (id: string): Scene =>
  scenes.find((s) => s.id === id) ?? people.find((s) => s.id === id) ?? rawSamples.find((s) => s.id === id) ?? scenes[0]!;
