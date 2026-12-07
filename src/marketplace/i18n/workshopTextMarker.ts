/**
 * Marque un texte défini hors d'un composant (constante de module) : il vaut
 * lui-même, et le test de couverture (`workshopText.test.ts`) le lit comme un
 * t("…"). Le composant l'affiche ensuite avec t(CONSTANTE). Sans dépendance :
 * importable depuis la logique partagée et le serveur.
 */
export const wt = <T extends string>(fr: T): T => fr;
