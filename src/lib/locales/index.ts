
import en from './en.json';
import ar from './ar.json';
import ur from './ur.json';
import he from './he.json';
import es from './es.json';
import fr from './fr.json';
import de from './de.json';
import it from './it.json';
import pt from './pt.json';
import nl from './nl.json';
import ru from './ru.json';
import zh from './zh.json';


const locales = {
  en,
  ar: { ...en, ...ar },
  ur: { ...en, ...ur },
  he: { ...en, ...he },
  es: { ...en, ...es },
  fr: { ...en, ...fr },
  de: { ...en, ...de },
  it: { ...en, ...it },
  pt: { ...en, ...pt },
  nl: { ...en, ...nl },
  ru: { ...en, ...ru },
  zh: { ...en, ...zh },
};

export default locales;
