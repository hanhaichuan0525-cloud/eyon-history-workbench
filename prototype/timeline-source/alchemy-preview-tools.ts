// Local preview only; never imported by production src/.
import { compileAlchemyEjs, parseEditedAlchemyEjs } from '../../src/alchemy/eventDocument.ts';
(window as any).AlchemyPreviewTools = { compileAlchemyEjs, parseEditedAlchemyEjs };
