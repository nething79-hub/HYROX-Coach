import { Coach } from "../types";
import coachThomas from "../src/assets/images/coach_thomas.png";
import coachAnna from "../src/assets/images/coach-anna.jpg";
import brandLogo from "../src/assets/images/hyrox-cult-fitness-logo.png";

/** Poster-Logo "HYROX by Cult Fitness" (weiss, transparenter Hintergrund) */
export const BRAND_LOGO: string = brandLogo;

export const COACH_IMAGES: Record<Coach, string> = {
  Thomas: coachThomas,
  Simon: "https://static.wixstatic.com/media/1476f9_15d471d8a983456797ed0cc9b05a8ab2~mv2.jpeg",
  Martin: "https://static.wixstatic.com/media/1476f9_2c88f4ef8a6d41a986bb0c8957d3845f~mv2.png",
  Lena: "https://static.wixstatic.com/media/1476f9_29bdd21645dc4f369b51d2b6dbfcce8e~mv2.jpg",
  Maja: "https://static.wixstatic.com/media/1476f9_55076f6607174d429216e4efc06a52a5~mv2.jpg",
  Jasmin: "https://static.wixstatic.com/media/1476f9_bd5bc057a08a4e8c80150491a75b1766~mv2.jpg",
  Anna: coachAnna
};

export const DEFAULT_EQUIPMENT =
  "Runs (350m/700m/1000m pro Runde), 2 Rower, 2 SkiErgs, 2 Cycling Bikes, 2 Tyres (40kg/25kg), KB je 2× (8/12/16/20/24/32), DB je 2× (8/10/15/17.5/20), LH je 2× (10/15/20), Plates je 4× (5/10/15/25), Springseile, Wallballs je 2x (4/5/6/9/10), 4x Sandbags (10/20kg), 10 Gummi- und 10 TRX Bänder, 2 Sled Push, 1 Sled Pull, 1 Skillmill, 1x Dippstation, 6x Walls";
