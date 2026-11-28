import { ArrowLeft } from 'lucide-react';
import type { AppRoute } from '../types/juridixe.ts';

interface LegalPageProps {
  doc: 'terms' | 'privacy' | 'notice';
  navigate: (next: AppRoute) => void;
}

interface Section {
  title: string;
  paragraphs: string[];
}

interface LegalDoc {
  title: string;
  sections: Section[];
}

// Champs à compléter avant publication : repérés par « À COMPLÉTER ».
const TODO = '[À COMPLÉTER]';

const DOCS: Record<LegalPageProps['doc'], LegalDoc> = {
  terms: {
    title: 'Conditions générales d’utilisation',
    sections: [
      {
        title: '1. Objet du service',
        paragraphs: [
          'Juridixe est une plateforme de mise en relation entre des justiciables (citoyens, entreprises) et des avocats déclarant être inscrits au Barreau de Côte d’Ivoire. Elle propose un annuaire d’avocats, un forum de questions juridiques, la prise de rendez-vous et un espace de suivi de dossiers.',
          'Juridixe n’est pas un cabinet d’avocats et ne fournit pas elle-même de conseil juridique.',
        ],
      },
      {
        title: '2. Nature des réponses du forum',
        paragraphs: [
          'Les réponses publiées sur le forum sont fournies par des avocats à titre d’information générale. Elles ne constituent pas une consultation juridique personnalisée et ne créent pas, à elles seules, de relation avocat-client.',
          'Pour une situation précise, prenez rendez-vous avec un avocat.',
        ],
      },
      {
        title: '3. Comptes et vérification des avocats',
        paragraphs: [
          'Vous vous engagez à fournir des informations exactes et à protéger vos identifiants. Les avocats sont soumis à une vérification de leurs justificatifs par l’équipe Juridixe avant de pouvoir répondre aux questions, être listés dans l’annuaire ou recevoir des rendez-vous.',
          'Cette vérification porte sur les pièces fournies ; elle ne remplace pas les contrôles que vous pouvez effectuer auprès du Barreau.',
        ],
      },
      {
        title: '4. Règles d’usage du forum',
        paragraphs: [
          'Ne publiez pas d’informations permettant d’identifier une personne (noms, numéros de téléphone, adresses, numéros de pièces d’identité ou de dossiers judiciaires), ni de propos injurieux, diffamatoires, illicites ou publicitaires.',
          'Une question publique est visible de tous les visiteurs. Une question « privée » n’est visible que de vous et des avocats vérifiés. Choisir « Masquer mon nom » cache votre nom, mais pas le contenu que vous écrivez.',
          'Tout utilisateur connecté peut signaler un message. Juridixe peut supprimer tout contenu contraire aux présentes règles. Vous pouvez supprimer vos propres questions à tout moment.',
        ],
      },
      {
        title: '5. Responsabilité',
        paragraphs: [
          'Juridixe met en œuvre des moyens raisonnables pour assurer la disponibilité et la sécurité du service, sans garantie d’absence d’interruption. Les avocats sont seuls responsables de leurs réponses et de leurs prestations. Les honoraires sont convenus directement entre l’avocat et son client.',
          `Limitations de responsabilité complémentaires : ${TODO} (à rédiger avec un conseil juridique).`,
        ],
      },
      {
        title: '6. Suspension et résiliation',
        paragraphs: [
          'Juridixe peut suspendre un compte en cas de violation des présentes conditions. Vous pouvez demander la suppression de votre compte via le contact indiqué dans la politique de confidentialité.',
        ],
      },
      {
        title: '7. Droit applicable',
        paragraphs: [
          `Les présentes conditions sont soumises au droit ivoirien. Juridiction compétente : ${TODO}.`,
        ],
      },
    ],
  },
  privacy: {
    title: 'Politique de confidentialité',
    sections: [
      {
        title: '1. Responsable du traitement',
        paragraphs: [`Éditeur : ${TODO} (raison sociale, forme juridique, adresse). Contact données personnelles : ${TODO} (adresse e-mail dédiée).`],
      },
      {
        title: '2. Données collectées',
        paragraphs: [
          'Compte : nom, adresse e-mail, ville, téléphone (facultatif), mot de passe (conservé uniquement sous forme hachée) ou identifiant Google si vous utilisez la connexion Google.',
          'Avocats : numéro d’inscription au Barreau, cabinet, adresse du cabinet, référence du justificatif, spécialités, tarif, présentation.',
          'Usage : questions et réponses du forum, avis, rendez-vous (notes et lien de visio), dossiers et documents que vous déposez, journal de sécurité (actions sensibles, connexions échouées).',
        ],
      },
      {
        title: '3. Finalités',
        paragraphs: [
          'Fournir le service (compte, annuaire, forum, rendez-vous, dossiers), vérifier les avocats, assurer la sécurité et la modération, et respecter nos obligations légales.',
        ],
      },
      {
        title: '4. Qui voit quoi',
        paragraphs: [
          'Les questions publiques et leurs réponses, ainsi que les fiches d’avocats vérifiés et les avis, sont visibles publiquement. Le contenu d’une question privée et son contexte confidentiel sont visibles de l’auteur et des avocats vérifiés. Les documents que vous partagez ne sont visibles que de l’avocat désigné.',
          'Les administrateurs de Juridixe accèdent aux informations nécessaires à la vérification des avocats, à la modération et à la sécurité.',
        ],
      },
      {
        title: '5. Sécurité',
        paragraphs: [
          'Certaines données sont chiffrées au repos (AES-256-GCM) : téléphone, adresse du cabinet, référence du justificatif, contexte confidentiel, notes et liens de rendez-vous, résumés et notes de dossiers, titres et contenus de documents. Le titre et le texte des questions et réponses du forum, ainsi que les avis, ne sont pas chiffrés car ils sont destinés à être lus.',
          'Aucune sécurité n’est absolue : ne publiez pas d’informations dont la divulgation vous causerait un préjudice grave.',
        ],
      },
      {
        title: '6. Prestataires et transferts',
        paragraphs: [
          'La connexion Google repose sur les services Google/Firebase, qui peuvent traiter des données hors de Côte d’Ivoire. Hébergeur : ' + TODO + '.',
        ],
      },
      {
        title: '7. Durée de conservation',
        paragraphs: [`${TODO} (durées par catégorie de données, à définir avec un conseil juridique).`],
      },
      {
        title: '8. Vos droits',
        paragraphs: [
          `Vous pouvez demander l’accès, la rectification ou la suppression de vos données en écrivant au contact ci-dessus. Autorité de contrôle et démarches de déclaration éventuelles : ${TODO} (à vérifier auprès d’un juriste).`,
        ],
      },
    ],
  },
  notice: {
    title: 'Mentions légales',
    sections: [
      {
        title: 'Éditeur du site',
        paragraphs: [
          `Raison sociale : ${TODO} (DayaTech ou autre entité réelle)`,
          `Forme juridique, capital, RCCM / numéro d’immatriculation : ${TODO}`,
          `Adresse du siège : ${TODO}`,
          `Téléphone et e-mail : ${TODO}`,
          `Directeur de la publication : ${TODO}`,
        ],
      },
      {
        title: 'Hébergement',
        paragraphs: [`Hébergeur : ${TODO} (nom et adresse)`],
      },
      {
        title: 'Statut de la plateforme',
        paragraphs: [
          'Juridixe est un service de mise en relation. Elle n’exerce pas la profession d’avocat et ne fournit pas de conseil juridique.',
        ],
      },
    ],
  },
};

export function LegalPage({ doc, navigate }: LegalPageProps) {
  const content = DOCS[doc];
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-10 flex flex-col gap-6">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline self-start cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Retour à l’accueil
      </button>

      <h1 className="font-display text-3xl text-on-surface">{content.title}</h1>

      <p className="text-xs text-on-surface-variant border border-outline-variant rounded p-3">
        Version provisoire : les mentions « {TODO} » doivent être renseignées et ce texte relu par un juriste avant
        l’ouverture publique du service.
      </p>

      {content.sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-on-surface">{s.title}</h2>
          {s.paragraphs.map((p, i) => (
            <p key={i} className="text-sm text-on-surface-variant leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
