import type { CleanInput, GenerateResult } from "./schema";

export const EXAMPLE_INPUT: CleanInput = {
  topic:
    "An old projectionist runs the last reel at a single-screen cinema on the night before it closes for good.",
  type: "short_film",
  language: "en",
  mood: "melancholic",
  artist: "",
};

export const EXAMPLE_RESULT: GenerateResult = {
  titles: {
    searchable: [
      "The Last Reel | English Short Film",
      "The Last Reel | Family Drama Short Film",
      "The Last Reel | A Short Film on a Closing Cinema",
    ],
    emotional: [
      "The Last Reel | one projector, one empty hall",
      "The Last Reel | forty years in the booth",
      "The Last Reel | the night the screen went dark",
    ],
    curiosity: [
      "The Last Reel | One Projector. One Last Show.",
      "The Last Reel | Who stays after the lights come up?",
      "The Last Reel | Why does he keep the final print?",
    ],
  },
  description: [
    "What does a projectionist do when the last show ends?",
    "The Last Reel, an English short film, streaming now.",
    "",
    "Synopsis:",
    "An old projectionist runs the final reel at a single-screen cinema on the night before it closes for good. The hall is empty, but he threads the print anyway, the way he has for decades.",
    "",
    "Directed by - [Director]",
    "Written by - [Writer]",
    "Produced by - [Producer]",
    "DOP - [DOP]",
    "Music - [Composer]",
    "Cast - [Cast]",
    "",
    "Watch more short films: [Link]",
  ].join("\n"),
  hashtags: [
    "#TheLastReel",
    "#ShortFilm",
    "#EnglishShortFilm",
    "#FamilyDrama",
    "#SingleScreen",
    "#Projectionist",
    "#OldCinema",
    "#IndieFilm",
  ],
};

export type ExampleTopic = { label: string } & CleanInput;

export const EXAMPLE_TOPICS: ExampleTopic[] = [
  {
    label: "Lighthouse",
    topic: "A lighthouse keeper's daughter keeps writing letters to a sailor who never came back.",
    type: "short_film",
    language: "en",
    mood: "melancholic",
    artist: "",
  },
  {
    label: "बारिश की छत",
    topic: "बारिश की पहली रात, पुरानी छत पर दो दोस्त बिछड़ने से पहले आख़िरी बार मिलते हैं।",
    type: "song",
    language: "hi",
    mood: "romantic",
    artist: "",
  },
  {
    label: "Mumbai local",
    topic: "Mumbai local mein roz milne wale do strangers, ek cutting chai aur ek missed station.",
    type: "song",
    language: "hinglish",
    mood: "playful",
    artist: "",
  },
];
