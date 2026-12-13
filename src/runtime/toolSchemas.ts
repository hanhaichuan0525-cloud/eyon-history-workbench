import { parseSingleJsonObject, type JsonObjectSelector } from '../core/json.ts';

export interface JsonSchemaObject {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  nullable?: boolean;
  properties?: Record<string, JsonSchemaObject>;
  required?: readonly string[];
  items?: JsonSchemaObject;
  enum?: readonly string[];
}

export const WORKBENCH_JSON_TOOL_NAME = 'submit_workbench_json';

const LIFE_DATE_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['known', 'unknown', 'alive', 'deceased'] },
    era: { type: 'string' },
    year: { type: 'integer', nullable: true, description: 'Integer year, or null/omitted when unknown or alive.' },
    month: { type: 'integer', nullable: true, description: 'Month 1-12, or null/omitted when unknown or alive.' },
    day: { type: 'integer', nullable: true, description: 'Day 1-31, or null/omitted when unknown or alive.' },
    precision: { type: 'string', enum: ['exact', 'approximate', 'unknown'] },
    label: { type: 'string' },
  },
  required: ['status', 'era', 'precision', 'label'],
};

const GENEALOGY_V2_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.genealogy.v2 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.genealogy.v2'] },
    requestId: { type: 'string' },
    focusCharacterId: { type: 'string' },
    focusCharacterName: { type: 'string' },
    depth: {
      type: 'object',
      properties: {
        ancestors: { type: 'integer' },
        descendants: { type: 'integer' },
        maxPerGeneration: { type: 'integer' },
      },
      required: ['ancestors', 'descendants', 'maxPerGeneration'],
    },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          mvuId: { type: 'string' },
          name: { type: 'string' },
          aliases: { type: 'array', items: { type: 'string' } },
          generation: { type: 'integer' },
          isFocus: { type: 'boolean' },
          isMvuCharacter: { type: 'boolean' },
          viewable: { type: 'boolean' },
          canInjectToRuin: { type: 'boolean' },
          provenance: { type: 'string', enum: ['explicit', 'inferred', 'generated'] },
          identity: {
            type: 'object',
            description: 'Optional special lineage metadata.',
            properties: {
              lineageKind: {
                type: 'string',
                enum: ['native', 'same-world-travel', 'cross-world-travel', 'possession', 'reincarnation', 'adoption', 'creation'],
              },
              note: { type: 'string' },
            },
          },
          birth: LIFE_DATE_SCHEMA,
          death: LIFE_DATE_SCHEMA,
          race: { type: 'string' },
          identities: { type: 'array', items: { type: 'string' } },
          professions: { type: 'array', items: { type: 'string' } },
          lifeLevel: { type: 'string' },
          relationToFocus: { type: 'string' },
          summary: { type: 'string' },
          profile: {
            type: 'object',
            description: 'Required non-empty personality sketch and lifeExperience short biography for every node.',
            properties: {
              personality: { type: 'string', description: 'Non-empty concrete personality sketch.' },
              lifeExperience: { type: 'string', description: 'Non-empty concrete short biography.' },
            },
            required: ['personality', 'lifeExperience'],
          },
          sourceRefs: { type: 'array', items: { type: 'string' } },
          historyRefs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                biographyId: { type: 'string' },
                stageId: { type: 'string' },
              },
              required: ['biographyId', 'stageId'],
            },
          },
        },
        required: [
          'id', 'name', 'generation', 'birth', 'death', 'race',
          'professions', 'relationToFocus', 'summary', 'profile',
        ],
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          relationType: { type: 'string' },
          label: { type: 'string' },
          track: { type: 'string', enum: ['body', 'soul', 'social', 'creation'] },
          period: {
            type: 'object',
            description: 'Optional active period for this edge.',
            properties: {
              from: LIFE_DATE_SCHEMA,
              to: LIFE_DATE_SCHEMA,
            },
          },
          sourceRefs: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'from', 'to', 'relationType', 'label'],
      },
    },
    referenceSummary: {
      type: 'object',
      properties: {
        familyNames: { type: 'array', items: { type: 'string' } },
        knownResidences: { type: 'array', items: { type: 'string' } },
        knownOrganizations: { type: 'array', items: { type: 'string' } },
        brief: { type: 'string' },
      },
      required: ['familyNames', 'knownResidences', 'knownOrganizations', 'brief'],
    },
    qualityChecks: {
      type: 'object',
      properties: {
        focusIsMvuCharacter: { type: 'boolean' },
        generatedNodesHaveProvenance: { type: 'boolean' },
        allNodesHaveLifeDates: { type: 'boolean' },
        allNodesHaveBasicProfiles: { type: 'boolean' },
        onlyMvuNodesCanInjectToRuin: { type: 'boolean' },
        noConflictNarrative: { type: 'boolean' },
      },
      required: [
        'focusIsMvuCharacter',
        'generatedNodesHaveProvenance',
        'allNodesHaveLifeDates',
        'allNodesHaveBasicProfiles',
        'onlyMvuNodesCanInjectToRuin',
        'noConflictNarrative',
      ],
    },
  },
  required: [
    'schema', 'requestId', 'focusCharacterId', 'focusCharacterName',
    'depth', 'nodes', 'edges', 'referenceSummary', 'qualityChecks',
  ],
};

const RUIN_PERIOD_ENUM = ['stable', 'transition', 'turbulent'] as const;
const RUIN_CAST_KIND_ENUM = ['person', 'family', 'organization', 'faction', 'community'] as const;

const RUIN_DATE_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    year: { type: 'integer' },
    month: { type: 'integer' },
    day: { type: 'integer' },
  },
  required: ['year', 'month', 'day'],
};

const RUIN_NODE_TIME_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    year: { type: 'integer' },
    month: { type: 'integer' },
    day: { type: 'integer' },
    hour: { type: 'integer' },
    minute: { type: 'integer' },
    label: { type: 'string' },
  },
  required: ['year', 'month', 'day', 'hour', 'minute', 'label'],
};

const RUIN_SPAN_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    start: RUIN_DATE_SCHEMA,
    end: RUIN_DATE_SCHEMA,
    label: { type: 'string' },
  },
  required: ['start', 'end', 'label'],
};

const RUIN_OUTLINE_SHIFT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    from: { type: 'string', enum: RUIN_PERIOD_ENUM },
    to: { type: 'string', enum: RUIN_PERIOD_ENUM },
    explanation: { type: 'string' },
  },
  required: ['from', 'to', 'explanation'],
};

const RUIN_EXPANSION_SHIFT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    from: { type: 'string', enum: RUIN_PERIOD_ENUM },
    to: { type: 'string', enum: RUIN_PERIOD_ENUM },
    explanation: { type: 'string' },
  },
  required: ['explanation'],
};

const RUIN_OUTLINE_CAST_ITEM_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    kind: { type: 'string', enum: RUIN_CAST_KIND_ENUM },
    identity: { type: 'string' },
    role: { type: 'string' },
  },
  required: ['name', 'kind', 'identity', 'role'],
};

const RUIN_EXPANSION_CAST_ITEM_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    kind: { type: 'string', enum: RUIN_CAST_KIND_ENUM },
    identity: { type: 'string' },
    role: { type: 'string' },
    desire: { type: 'string' },
    constraint: { type: 'string' },
    inference: { type: 'boolean' },
  },
  required: ['name', 'kind', 'identity', 'role', 'desire', 'constraint', 'inference'],
};

const RUIN_FUSION_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    normalOrder: { type: 'string' },
    latentFault: { type: 'string' },
    pressuredActors: { type: 'array', items: { type: 'string' } },
    bridge: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['person', 'resource', 'institution', 'location', 'relationship', 'technology', 'custom', 'other'],
        },
        name: { type: 'string' },
        explanation: { type: 'string' },
      },
      required: ['type', 'name', 'explanation'],
    },
    triggerImpact: { type: 'string' },
    forcedDecision: { type: 'string' },
    irreversibleTurn: { type: 'string' },
    historicalResult: { type: 'string' },
  },
  required: [
    'normalOrder', 'latentFault', 'pressuredActors', 'bridge',
    'triggerImpact', 'forcedDecision', 'irreversibleTurn', 'historicalResult',
  ],
};

const RUIN_CANON_INTERPRETATION_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    mode: { type: 'string', enum: ['independent-event', 'alternative-interpretation'] },
    hypothesis: { type: 'string' },
    evidenceFactRefs: { type: 'array', items: { type: 'string' } },
    evidencePassageRefs: { type: 'array', items: { type: 'string' } },
    eventUsages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          eventRef: { type: 'string' },
          usage: { type: 'string', enum: ['occurs', 'aftermath', 'recollection', 'evidence', 'background'] },
          explanation: { type: 'string' },
        },
        required: ['eventRef', 'usage', 'explanation'],
      },
    },
    assumptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          evidenceFactRefs: { type: 'array', items: { type: 'string' } },
          evidencePassageRefs: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          alternatives: { type: 'array', items: { type: 'string' } },
        },
        required: ['claim', 'evidenceFactRefs', 'evidencePassageRefs', 'confidence', 'alternatives'],
      },
    },
  },
  required: ['mode', 'hypothesis', 'evidenceFactRefs', 'evidencePassageRefs', 'eventUsages', 'assumptions'],
};

const RUIN_TASK_INTERPRETATION_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    sourceText: { type: 'string' },
    primarySubject: { type: 'string' },
    eventAnchor: { type: 'string' },
    castDemand: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['single', 'ensemble', 'open'] },
        minimumDistinctActors: { type: 'integer' },
        requiredKinds: { type: 'array', items: { type: 'string' } },
        selectionRule: { type: 'string' },
      },
      required: ['mode', 'minimumDistinctActors', 'requiredKinds', 'selectionRule'],
    },
    mustServe: { type: 'array', items: { type: 'string' } },
    materialRole: { type: 'string', enum: ['support-only'] },
  },
  required: ['sourceText', 'primarySubject', 'eventAnchor', 'castDemand', 'mustServe', 'materialRole'],
};

const RUIN_TASK_FIT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    subjectServed: { type: 'string' },
    eventAnchorServed: { type: 'string' },
    servedRequirements: { type: 'array', items: { type: 'string' } },
    contributions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          actor: { type: 'string' },
          action: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['actor', 'action', 'reason'],
      },
    },
  },
  required: ['subjectServed', 'eventAnchorServed', 'servedRequirements', 'contributions'],
};

const RUIN_NODE_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: ['origin', 'process', 'anomaly', 'result'] },
    time: RUIN_NODE_TIME_SCHEMA,
    location: { type: 'string' },
    title: { type: 'string' },
    summary: { type: 'string' },
    cause: { type: 'string' },
    causalMechanism: { type: 'string' },
    participants: { type: 'array', items: { type: 'string' } },
    interests: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          actor: { type: 'string' },
          wants: { type: 'string' },
          fears: { type: 'string' },
        },
        required: ['actor', 'wants', 'fears'],
      },
    },
    materialConditions: { type: 'array', items: { type: 'string' } },
    opposition: { type: 'string' },
    visibleTrace: { type: 'string' },
    intervention: { type: 'string' },
    possibleBranches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          condition: { type: 'string' },
          consequence: { type: 'string' },
        },
        required: ['condition', 'consequence'],
      },
    },
    inference: { type: 'boolean' },
  },
  required: ['id', 'title', 'summary'],
};

const RUIN_OUTLINE_NODE_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: RUIN_NODE_SCHEMA.properties,
  required: ['id', 'kind', 'time', 'location', 'title', 'summary', 'visibleTrace', 'participants'],
};

const RUIN_OUTLINES_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.ruin.outlines.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.ruin.outlines.v1'] },
    requestId: { type: 'string' },
    taskInterpretation: RUIN_TASK_INTERPRETATION_SCHEMA,
    sharedCast: { type: 'array', items: RUIN_OUTLINE_CAST_ITEM_SCHEMA },
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          candidateKey: { type: 'string' },
          branchSignature: {
            type: 'object',
            properties: {
              actor: { type: 'string' },
              action: { type: 'string' },
              object: { type: 'string' },
              mechanism: { type: 'string' },
              outcome: { type: 'string' },
            },
            required: ['actor', 'action', 'object', 'mechanism', 'outcome'],
          },
          taskFit: RUIN_TASK_FIT_SCHEMA,
          canonInterpretation: RUIN_CANON_INTERPRETATION_SCHEMA,
          title: { type: 'string' },
          premise: { type: 'string' },
          summary: { type: 'string' },
          historicalResult: { type: 'string' },
          span: RUIN_SPAN_SCHEMA,
          shift: RUIN_OUTLINE_SHIFT_SCHEMA,
          cast: { type: 'array', items: RUIN_OUTLINE_CAST_ITEM_SCHEMA },
          nodes: { type: 'array', items: RUIN_OUTLINE_NODE_SCHEMA },
        },
        required: ['candidateKey', 'branchSignature', 'title', 'premise', 'summary', 'span', 'shift', 'nodes', 'cast'],
      },
    },
  },
  required: ['schema', 'requestId', 'candidates'],
};

const RUIN_EXPANSION_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.ruin.expansion.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.ruin.expansion.v1'] },
    requestId: { type: 'string' },
    candidateKey: { type: 'string' },
    candidate: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        premise: { type: 'string' },
        summary: { type: 'string' },
        historyProse: { type: 'string' },
        fusion: RUIN_FUSION_SCHEMA,
        shift: RUIN_EXPANSION_SHIFT_SCHEMA,
        nodes: { type: 'array', items: RUIN_NODE_SCHEMA },
        cast: { type: 'array', items: RUIN_EXPANSION_CAST_ITEM_SCHEMA },
        historicalTexture: {
          type: 'object',
          properties: {
            dailyLife: { type: 'array', items: { type: 'string' } },
            institutions: { type: 'array', items: { type: 'string' } },
            materialCulture: { type: 'array', items: { type: 'string' } },
            socialDivisions: { type: 'array', items: { type: 'string' } },
          },
          required: ['dailyLife', 'institutions', 'materialCulture', 'socialDivisions'],
        },
        inferenceNotes: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'premise', 'summary', 'historyProse', 'fusion', 'shift', 'nodes', 'cast', 'historicalTexture'],
    },
  },
  required: ['schema', 'requestId', 'candidateKey', 'candidate'],
};

const RUIN_TASK_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.ruin-task.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.ruin-task.v1'] },
    task: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        mode: { type: 'string', enum: ['个人', '团队'] },
        status: { type: 'string', enum: ['进行中'] },
        attention: { type: 'string', enum: ['高', '中', '低'] },
        progress: { type: 'string' },
        detail: { type: 'string' },
        objective: { type: 'string' },
        difficulty: { type: 'string', enum: ['D', 'C', 'B', 'A', 'S'] },
        itemReward: { type: 'string' },
      },
      required: ['title', 'mode', 'status', 'attention', 'progress', 'detail', 'objective', 'difficulty', 'itemReward'],
    },
  },
  required: ['schema', 'task'],
};

const BIOGRAPHY_DATE_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    year: { type: 'integer', nullable: true, description: 'Integer calendar year, or null when using age-only mode or unknown.' },
    month: { type: 'integer', nullable: true, description: 'Month 1-12, or null when unknown.' },
    day: { type: 'integer', nullable: true, description: 'Day 1-31, or null when unknown.' },
    hour: { type: 'integer', nullable: true, description: 'Optional hour precision, or null/omitted when unused.' },
    age: { type: 'integer', nullable: true, description: 'Integer character age, or null when using calendar-only mode or unknown.' },
    era: { type: 'string', description: 'Optional historical era name.' },
  },
  required: ['year', 'month', 'day', 'age'],
};

const BIOGRAPHY_USAGE_ITEM_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    biographyId: { type: 'string' },
    stageId: { type: 'string' },
    usage: { type: 'string', enum: ['factAnchor', 'parallelView', 'relationshipBridge', 'legacy', 'sourceConflict'] },
  },
  required: ['biographyId', 'stageId', 'usage'],
};

const BIOGRAPHY_PLAN_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.biography.plan.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.biography.plan.v1'] },
    requestId: { type: 'string' },
    playerDirective: {
      type: 'object',
      properties: {
        raw: { type: 'string' },
        interpretedTarget: { type: 'string' },
        hardTimeScope: { type: 'string' },
        primaryDirection: { type: 'string' },
        secondaryInterests: { type: 'array', items: { type: 'string' } },
        reconciliation: { type: 'string' },
      },
      required: ['raw', 'interpretedTarget', 'hardTimeScope', 'primaryDirection', 'secondaryInterests', 'reconciliation'],
    },
    target: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['person', 'region', 'object', 'organ', 'institution', 'concept', 'entity'] },
        name: { type: 'string' },
        aliases: { type: 'array', items: { type: 'string' } },
        sourceRefs: { type: 'array', items: { type: 'string' } },
        playerReference: { type: 'string' },
        inference: { type: 'boolean' },
      },
      required: ['name', 'aliases', 'sourceRefs'],
    },
    presentation: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
      },
    },
    subjectAnchor: { type: 'string' },
    changeAxis: { type: 'string' },
    meaningCarrier: { type: 'string' },
    dramaticQuestion: { type: 'string' },
    dominantAxis: { type: 'string', enum: ['subjectAnchor', 'changeAxis', 'meaningCarrier', 'dramaticQuestion'] },
    span: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['calendar', 'age', 'mixed'] },
        start: BIOGRAPHY_DATE_SCHEMA,
        end: BIOGRAPHY_DATE_SCHEMA,
        label: { type: 'string' },
      },
      required: ['mode', 'start', 'end'],
    },
    originTitle: { type: 'string' },
    statusTitle: { type: 'string' },
    eventAssignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          passageId: { type: 'string' },
          eventId: { type: 'string' },
          summary: { type: 'string' },
          usage: { type: 'string', enum: ['occurs', 'aftermath', 'recollection', 'evidence', 'background'] },
          sourceRefs: { type: 'array', items: { type: 'string' } },
        },
        required: ['passageId', 'eventId', 'summary', 'usage', 'sourceRefs'],
      },
    },
    stages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: ['stable', 'transition', 'turbulent'] },
          diceMaterial: { type: 'string' },
          title: { type: 'string' },
          span: {
            type: 'object',
            properties: {
              start: BIOGRAPHY_DATE_SCHEMA,
              end: BIOGRAPHY_DATE_SCHEMA,
            },
            required: ['start', 'end'],
          },
          theme: { type: 'string' },
          introduced: { type: 'array', items: { type: 'string' } },
          stalled: { type: 'boolean' },
          driver: { type: 'string', enum: ['player', 'world'] },
          sourceRefs: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'type', 'diceMaterial', 'title', 'span', 'theme', 'sourceRefs'],
      },
    },
    summary: { type: 'string' },
    indexes: {
      type: 'object',
      properties: {
        people: { type: 'array', items: { type: 'string' } },
        factions: { type: 'array', items: { type: 'string' } },
        objects: { type: 'array', items: { type: 'string' } },
        locations: { type: 'array', items: { type: 'string' } },
        themes: { type: 'array', items: { type: 'string' } },
        potentialRuinLinks: { type: 'array', items: { type: 'string' } },
      },
      required: ['people', 'factions', 'objects', 'locations', 'themes', 'potentialRuinLinks'],
    },
    qualityChecks: {
      type: 'object',
      properties: {
        playerDirectionFulfilled: { type: 'boolean' },
        hardTimeScopeRespected: { type: 'boolean' },
        worldbookConsistent: { type: 'boolean' },
        diceIntegratedWithoutHijacking: { type: 'boolean' },
        existingBiographiesUsedResponsibly: { type: 'boolean' },
      },
      required: [
        'playerDirectionFulfilled',
        'hardTimeScopeRespected',
        'worldbookConsistent',
        'diceIntegratedWithoutHijacking',
        'existingBiographiesUsedResponsibly',
      ],
    },
    sourceRefs: { type: 'array', items: { type: 'string' } },
    explorationClues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          era: { type: 'string' },
          timeLabel: { type: 'string' },
          place: { type: 'string' },
          targetLabel: { type: 'string' },
          gap: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
          stake: { type: 'string' },
        },
        required: ['title', 'gap'],
      },
    },
  },
  required: [
    'schema', 'requestId', 'target', 'span', 'originTitle', 'statusTitle',
    'eventAssignments', 'stages', 'summary', 'sourceRefs',
  ],
};

const BIOGRAPHY_PASSAGE_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.biography.passage.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.biography.passage.v1'] },
    requestId: { type: 'string' },
    passageId: { type: 'string' },
    kind: { type: 'string', enum: ['origin', 'stage', 'status'] },
    title: { type: 'string' },
    content: { type: 'string' },
    people: { type: 'array', items: { type: 'string' } },
    factions: { type: 'array', items: { type: 'string' } },
    objects: { type: 'array', items: { type: 'string' } },
    locations: { type: 'array', items: { type: 'string' } },
    sourceRefs: { type: 'array', items: { type: 'string' } },
    biographyUsage: { type: 'array', items: BIOGRAPHY_USAGE_ITEM_SCHEMA },
    eventId: { type: 'string' },
    eventUsage: { type: 'string', enum: ['occurs', 'aftermath', 'recollection', 'evidence', 'background'] },
    inference: { type: 'boolean' },
    elementChecklist: {
      type: 'object',
      properties: {
        sceneGrounded: { type: 'boolean' },
        figureVivid: { type: 'boolean' },
        decisiveMoment: { type: 'boolean' },
      },
      required: ['sceneGrounded', 'figureVivid', 'decisiveMoment'],
    },
  },
  required: [
    'schema', 'requestId', 'passageId', 'kind', 'title', 'content',
    'people', 'factions', 'objects', 'locations', 'sourceRefs', 'biographyUsage',
    'eventId', 'eventUsage', 'inference', 'elementChecklist',
  ],
};

const BIOGRAPHY_PASSAGE_BATCH_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.biography.passage.batch.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.biography.passage.batch.v1'] },
    requestId: { type: 'string' },
    passages: {
      type: 'array',
      items: BIOGRAPHY_PASSAGE_V1_SCHEMA,
    },
  },
  required: ['schema', 'requestId', 'passages'],
};

const BUTTERFLY_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.butterfly.v1 JSON object.',
  properties: {
    schema: { type: 'string', enum: ['eyon.butterfly.v1'] },
    requestId: { type: 'string' },
    runId: { type: 'string' },
    effect: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        roll: { type: 'integer' },
        scope: {
          type: 'string',
          enum: ['个人', '双人', '小队', '聚落', '城市', '省份级地区', '国家', '跨国', '大陆'],
        },
        presentLanding: { type: 'string' },
        perceptibleEvidence: { type: 'array', items: { type: 'string' } },
        ruinActionRecord: { type: 'string' },
        historicalEvolution: { type: 'string' },
        historicalKeywords: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'roll', 'scope', 'presentLanding', 'perceptibleEvidence',
        'ruinActionRecord', 'historicalEvolution', 'historicalKeywords',
      ],
    },
    causalStages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          order: { type: 'integer' },
          time: { type: 'string' },
          carrier: { type: 'string' },
          change: { type: 'string' },
          linkToNext: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['order', 'time', 'carrier', 'change', 'linkToNext', 'sourceIds'],
      },
    },
    directEffects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          time: { type: 'string' },
          stateHint: { type: 'string' },
          change: { type: 'string' },
          continuousState: {
            type: 'object',
            properties: {
              dimension: { type: 'string' },
              value: { type: 'string' },
              start: { type: 'string' },
              end: { type: 'string' },
              world: { type: 'string' },
            },
            required: ['dimension', 'value', 'start'],
          },
        },
        required: ['subject', 'change'],
      },
    },
    sourceIds: { type: 'array', items: { type: 'string' } },
    inferences: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          basisSourceIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['content', 'basisSourceIds'],
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
    qualityChecks: {
      type: 'object',
      properties: {
        anchorsUntouched: { type: 'boolean' },
        scopeRespected: { type: 'boolean' },
        causalChainComplete: { type: 'boolean' },
        presentEvidenceConcrete: { type: 'boolean' },
        playerAgencyPreserved: { type: 'boolean' },
        canonConflictsResolved: { type: 'boolean' },
      },
      required: [
        'anchorsUntouched',
        'scopeRespected',
        'causalChainComplete',
        'presentEvidenceConcrete',
        'playerAgencyPreserved',
        'canonConflictsResolved',
      ],
    },
  },
  required: [
    'schema', 'requestId', 'runId', 'effect',
    'causalStages', 'sourceIds', 'inferences', 'warnings', 'qualityChecks',
  ],
};

const SHIXIANG_QUALITY_ENUM = ['common', 'fine', 'rare', 'epic', 'legend', 'myth', 'unique'] as const;

const SHIXIANG_PERSON_GEAR_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    quality: { type: 'string', enum: SHIXIANG_QUALITY_ENUM },
    kind: { type: 'string' },
    cost: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    effects: { type: 'array', items: { type: 'string' } },
    effect: { type: 'string' },
    lore: { type: 'string' },
    detail: { type: 'string' },
  },
  required: ['name', 'quality', 'effect'],
};

const SHIXIANG_ATTR_POINT_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    base: { type: 'integer' },
    allocated: { type: 'integer' },
  },
  required: ['base', 'allocated'],
};

const SHIXIANG_RITUAL_SUPPLY_SCHEMA: JsonSchemaObject = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    quantity: { type: 'string' },
    quality: { type: 'string', enum: SHIXIANG_QUALITY_ENUM },
    valuation: { type: 'string' },
  },
  required: ['name'],
};

const SHIXIANG_DOSSIER_SCHEMAS = {
  person: {
    type: 'object',
    properties: {
      identity: { type: 'string' },
      encounter: { type: 'string' },
      anchorId: { type: 'string' },
      disposition: { type: 'string' },
      background: { type: 'string' },
      profile: {
        type: 'object',
        properties: {
          species: { type: 'string' },
          gender: { type: 'string' },
          ageAtAnchor: { type: 'string' },
          lifeTier: { type: 'string' },
          level: { type: 'integer' },
          occupation: { type: 'string' },
          stature: { type: 'string' },
          appearance: { type: 'string' },
          clothing: { type: 'string' },
          likes: { type: 'string' },
          manner: { type: 'string' },
          stats: {
            type: 'object',
            properties: {
              attributes: {
                type: 'object',
                properties: {
                  strength: SHIXIANG_ATTR_POINT_SCHEMA,
                  dexterity: SHIXIANG_ATTR_POINT_SCHEMA,
                  constitution: SHIXIANG_ATTR_POINT_SCHEMA,
                  intelligence: SHIXIANG_ATTR_POINT_SCHEMA,
                  spirit: SHIXIANG_ATTR_POINT_SCHEMA,
                },
                required: ['strength', 'dexterity', 'constitution', 'intelligence', 'spirit'],
              },
              resourceMultipliers: {
                type: 'object',
                properties: {
                  hp: { type: 'number' },
                  mpSp: { type: 'number' },
                },
                required: ['hp', 'mpSp'],
              },
            },
            required: ['attributes'],
          },
        },
      },
      characterInfo: { type: 'string' },
      relationships: { type: 'array', items: { type: 'string' } },
      abilities: { type: 'array', items: SHIXIANG_PERSON_GEAR_SCHEMA },
      gear: { type: 'array', items: SHIXIANG_PERSON_GEAR_SCHEMA },
      ascension: {
        type: 'array',
        description: 'Ascension abilities held at the anchor node. Required fields by kind: element/authority/divinity require effect; law requires passiveName, passiveEffect, activeName, activeEffect, and description; domain requires description.',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['element', 'authority', 'law', 'divinity', 'domain'] },
            name: { type: 'string' },
            limit: { type: 'string' },
            entryId: { type: 'string' },
            effect: { type: 'string' },
            passiveName: { type: 'string' },
            passiveEffect: { type: 'string' },
            activeName: { type: 'string' },
            activeEffect: { type: 'string' },
            description: { type: 'string' },
          },
          required: ['kind', 'name', 'limit', 'entryId'],
        },
      },
      uniqueReason: { type: 'string' },
      whereabouts: { type: 'string' },
    },
    required: ['identity', 'encounter'],
  },
  item: {
    type: 'object',
    properties: {
      identity: { type: 'string' },
      encounter: { type: 'string' },
      formFactor: { type: 'string' },
      use: { type: 'string' },
      specs: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          statLine: { type: 'string' },
          effectiveRange: { type: 'string' },
          cost: { type: 'string' },
          valuation: { type: 'string' },
          certification: { type: 'string' },
          material: { type: 'string' },
          currentState: { type: 'string' },
        },
      },
      tags: { type: 'array', items: { type: 'string' } },
      effects: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            trigger: { type: 'string' },
            effect: { type: 'string' },
            limit: { type: 'string' },
          },
          required: ['name', 'trigger', 'effect'],
        },
      },
      lore: { type: 'string' },
      craft: { type: 'string' },
      versions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            detail: { type: 'string' },
          },
          required: ['name', 'detail'],
        },
      },
      custodians: { type: 'array', items: { type: 'string' } },
      distribution: { type: 'string' },
      appraisal: { type: 'string' },
      wearOrStorage: { type: 'string' },
      taboo: { type: 'string' },
      itemInfo: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['formFactor', 'use'],
  },
  custom: {
    type: 'object',
    properties: {
      practice: { type: 'string' },
      participants: { type: 'string' },
      occasion: { type: 'string' },
      placeScope: { type: 'string' },
      circulationStatus: { type: 'string', enum: ['仍在实行', '停行', '已失传', '已结束', '待考'] },
      gathering: {
        type: 'object',
        properties: {
          attendance: { type: 'string' },
          location: { type: 'string' },
          duration: { type: 'string' },
        },
      },
      groupBenefit: {
        type: 'object',
        description: 'Optional group effect for a custom. When kind is "status", duration is required.',
        properties: {
          kind: { type: 'string', enum: ['status', 'situational'] },
          name: { type: 'string' },
          recipients: { type: 'string' },
          trigger: { type: 'string' },
          effect: { type: 'string' },
          duration: { type: 'string' },
          stacks: { type: 'integer' },
          limit: { type: 'string' },
        },
        required: ['kind', 'name', 'recipients', 'trigger', 'effect'],
      },
      impactScale: { type: 'array', items: { type: 'string' } },
      groupShaping: { type: 'array', items: { type: 'string' } },
      userOpportunities: { type: 'array', items: { type: 'string' } },
      variants: { type: 'array', items: { type: 'string' } },
      exceptions: { type: 'array', items: { type: 'string' } },
      currentPractice: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['practice', 'participants', 'occasion', 'placeScope'],
  },
  ritual: {
    type: 'object',
    properties: {
      purpose: { type: 'string' },
      requirements: { type: 'string' },
      specs: {
        type: 'object',
        properties: {
          tier: { type: 'string' },
          range: { type: 'string' },
          duration: { type: 'string' },
          complexity: { type: 'string' },
          coreAttr: { type: 'string' },
          resourceCost: { type: 'string' },
          baseDC: { type: 'string' },
          prepTime: { type: 'string' },
          reductions: { type: 'array', items: { type: 'string' } },
        },
      },
      tools: { type: 'array', items: SHIXIANG_RITUAL_SUPPLY_SCHEMA },
      consumed: { type: 'array', items: SHIXIANG_RITUAL_SUPPLY_SCHEMA },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            actor: { type: 'string' },
            action: { type: 'string' },
            condition: { type: 'string' },
          },
          required: ['title', 'action'],
        },
      },
      result: { type: 'string' },
      failure: { type: 'string' },
      interruption: { type: 'string' },
      witnessRules: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['purpose', 'steps', 'result'],
  },
  faith: {
    type: 'object',
    properties: {
      objectProfile: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string' },
          facts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
              },
              required: ['label', 'value'],
            },
          },
        },
        required: ['name'],
      },
      objectOfFaith: { type: 'string' },
      centralBelief: { type: 'array', items: { type: 'string' } },
      congregation: {
        type: 'object',
        properties: {
          audience: { type: 'string' },
          scale: { type: 'string' },
          distribution: { type: 'string' },
        },
      },
      holySite: {
        type: 'object',
        properties: {
          location: { type: 'string' },
          significance: { type: 'string' },
        },
        required: ['location'],
      },
      practice: { type: 'string' },
      authority: { type: 'string' },
      branches: { type: 'array', items: { type: 'string' } },
      disputes: { type: 'array', items: { type: 'string' } },
      dailyLife: { type: 'string' },
      spread: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['centralBelief'],
  },
  organization: {
    type: 'object',
    properties: {
      scale: { type: 'string' },
      purpose: { type: 'string' },
      structure: { type: 'string' },
      membership: {
        type: 'object',
        properties: {
          composition: { type: 'string' },
          foundingSize: { type: 'string' },
          latestSize: { type: 'string' },
          peakSize: { type: 'string' },
        },
      },
      activityMode: { type: 'string' },
      operatingArea: { type: 'string' },
      affiliation: { type: 'string' },
      leadership: {
        type: 'object',
        properties: {
          governance: { type: 'string' },
          founder: { type: 'string' },
          currentLeader: { type: 'string' },
          lastLeader: { type: 'string' },
          termCount: { type: 'integer' },
          successionCount: { type: 'integer' },
          generationCount: { type: 'integer' },
        },
      },
      headquarters: { type: 'string' },
      admission: { type: 'string' },
      resources: { type: 'array', items: { type: 'string' } },
      codes: { type: 'array', items: { type: 'string' } },
      factions: { type: 'array', items: { type: 'string' } },
      relations: { type: 'array', items: { type: 'string' } },
      currentStatus: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['scale', 'purpose', 'structure'],
  },
  creature: {
    type: 'object',
    properties: {
      template: { type: 'string', enum: ['population', 'flora', 'unusual', 'species', 'individual'] },
      taxonomy: { type: 'string' },
      activity: { type: 'string' },
      ecology: { type: 'string' },
      survival: { type: 'string' },
      status: { type: 'string' },
      ageOrLifespan: { type: 'string' },
      recognition: { type: 'string' },
      habitats: { type: 'array', items: { type: 'string' } },
      behavior: { type: 'string' },
      population: { type: 'string' },
      appearance: { type: 'string' },
      lifecycle: { type: 'string' },
      signs: { type: 'array', items: { type: 'string' } },
      hazards: { type: 'array', items: { type: 'string' } },
      materialUses: { type: 'array', items: { type: 'string' } },
      lifeTier: { type: 'string' },
      uniqueReason: { type: 'string' },
    },
    required: ['recognition'],
  },
  place: {
    type: 'object',
    properties: {
      template: { type: 'string', enum: ['venue', 'route', 'settlement', 'domain', 'landscape', 'ruin'] },
      status: { type: 'string' },
      size: { type: 'string' },
      leadership: { type: 'string' },
      jurisdiction: { type: 'string' },
      landmarks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            detail: { type: 'string' },
          },
          required: ['name', 'detail'],
        },
      },
      tenures: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            holder: { type: 'string' },
            role: { type: 'string' },
            start: { type: 'string' },
            end: { type: 'string' },
            period: { type: 'string' },
            note: { type: 'string' },
          },
          required: ['id', 'holder'],
        },
      },
      geography: { type: 'string' },
      access: { type: 'string' },
      definingFeature: { type: 'string' },
      districts: { type: 'array', items: { type: 'string' } },
      transport: { type: 'string' },
      trades: { type: 'array', items: { type: 'string' } },
      polity: { type: 'string' },
      territory: { type: 'string' },
      population: { type: 'string' },
      finance: { type: 'string' },
      diplomacy: { type: 'string' },
      borders: { type: 'string' },
      previousUse: { type: 'string' },
      remains: { type: 'array', items: { type: 'string' } },
      entryConditions: { type: 'string' },
      dangers: { type: 'array', items: { type: 'string' } },
      uniqueReason: { type: 'string' },
    },
    required: ['geography', 'definingFeature'],
  },
} satisfies Record<string, JsonSchemaObject>;

function buildShixiangSchema(schemaId: string, dossierSchema: JsonSchemaObject): JsonSchemaObject {
  return {
    type: 'object',
    description: `Complete Shixiang exhibit JSON document (${schemaId}) matching the prompt contract.`,
    properties: {
      title: { type: 'string' },
      subtypes: { type: 'array', items: { type: 'string' } },
      intro: { type: 'string' },
      history: { type: 'string' },
      annals: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            period: { type: 'string' },
            title: { type: 'string' },
            change: { type: 'string' },
            stage: {
              type: 'string',
              enum: ['birth', 'origin', 'development', 'turning-point', 'late', 'death', 'end', 'last-record', 'legacy'],
            },
            era: { type: 'string' },
            start: { type: 'string' },
            end: { type: 'string' },
            place: { type: 'string' },
            tenureId: { type: 'string' },
            people: { type: 'array', items: { type: 'string' } },
            evidenceRefs: { type: 'array', items: { type: 'string' } },
          },
          required: ['id', 'period', 'title', 'change'],
        },
      },
      hook: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          clue: { type: 'string' },
          action: { type: 'string' },
          verifySteps: { type: 'array', items: { type: 'string' } },
          interest: { type: 'string' },
          targetLabel: { type: 'string' },
          entryId: { type: 'string' },
          place: { type: 'string' },
          era: { type: 'string' },
          start: { type: 'string' },
          end: { type: 'string' },
        },
        required: ['title', 'clue', 'action', 'interest'],
      },
      fusion: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            cardId: { type: 'string' },
            contribution: { type: 'string' },
            target: { type: 'string' },
          },
          required: ['cardId', 'contribution', 'target'],
        },
      },
      worldClaims: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            claim: { type: 'string' },
            sourceIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['claim', 'sourceIds'],
        },
      },
      uncertainties: { type: 'array', items: { type: 'string' } },
      dossier: dossierSchema,
      extraSections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            content: { type: 'string' },
          },
          required: ['title', 'content'],
        },
      },
    },
    required: [
      'title', 'subtypes', 'intro', 'history', 'annals',
      'hook', 'fusion', 'worldClaims', 'uncertainties', 'dossier',
    ],
  };
}

const SHIXIANG_V1_SCHEMA: JsonSchemaObject = buildShixiangSchema('eyon.shixiang.v1', {
  type: 'object',
  description: 'Form-specific dossier object matching the prompt contract.',
});

const SHIXIANG_HISTORY_REVISION_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Shortened Shixiang person history JSON object (eyon.shixiang.history-revision.v1).',
  properties: {
    history: { type: 'string' },
  },
  required: ['history'],
};

const SHIXIANG_FORM_SCHEMA_IDS: Record<string, string> = {
  人物: 'eyon.shixiang.person.v1',
  物品: 'eyon.shixiang.item.v1',
  民俗: 'eyon.shixiang.custom.v1',
  仪式: 'eyon.shixiang.ritual.v1',
  信仰: 'eyon.shixiang.faith.v1',
  组织: 'eyon.shixiang.organization.v1',
  生物: 'eyon.shixiang.creature.v1',
  地点: 'eyon.shixiang.place.v1',
};

export function shixiangToolSchemaIdForForm(form: string): string {
  return SHIXIANG_FORM_SCHEMA_IDS[form] ?? 'eyon.shixiang.v1';
}

const RUIN_AUTOMATIC_ERA_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  // 不使用 oneOf/anyOf/additionalProperties/const 以兼容 Vertex；可判定时填 era/reason/sourceRefs，无法判定时仅填 error。
  description: 'Complete eyon.ruin.automatic-era.v1 JSON object resolving the single target historical era (or error when unresolvable).',
  properties: {
    era: {
      type: 'string',
      description: 'Resolved real historical era name; omit when returning error.',
    },
    reason: {
      type: 'string',
      description: 'Concise historical basis (at most 600 characters); omit when returning error.',
    },
    sourceRefs: {
      type: 'array',
      description: 'Non-empty list of sourceId handles (e.g. ERA1) referenced from the provided sources.',
      items: { type: 'string' },
    },
    error: {
      type: 'string',
      description: 'Only set when sources contradict materially, requested era does not exist, or the sole matching era is after present time; omit otherwise.',
    },
  },
};

const GENEALOGY_PROFILE_TOPUP_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.genealogy.profile-topup.v1 JSON object supplying missing personality and lifeExperience profiles for genealogy nodes.',
  properties: {
    profiles: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          personality: { type: 'string' },
          lifeExperience: { type: 'string' },
        },
        required: ['name', 'personality', 'lifeExperience'],
      },
    },
  },
  required: ['profiles'],
};

const RUIN_AGE_REVIEW_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.ruin.age-review.v1 JSON object returning the age-reviewed historyProse for one ruin candidate.',
  properties: {
    schema: { type: 'string', enum: ['eyon.ruin.age-review.v1'] },
    requestId: { type: 'string' },
    candidateKey: { type: 'string' },
    historyProse: { type: 'string' },
  },
  required: ['schema', 'requestId', 'candidateKey', 'historyProse'],
};

const RUIN_CUTOFF_VERDICT_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.ruin.cutoff-verdict.v1 JSON object indicating PASS or BLOCK for earlier historical cutoff verification.',
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'BLOCK'] },
  },
  required: ['verdict'],
};

const BIOGRAPHY_CONTINUITY_PATCH_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.biography.continuity-patch.v1 JSON object containing minimal text replacement patches and unresolved continuity issues.',
  properties: {
    schema: { type: 'string', enum: ['eyon.biography.continuity-patch.v1'] },
    requestId: { type: 'string' },
    patches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          passageId: { type: 'string' },
          replacements: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                from: { type: 'string' },
                to: { type: 'string' },
              },
              required: ['from', 'to'],
            },
          },
          indexes: {
            type: 'object',
            properties: {
              people: { type: 'array', items: { type: 'string' } },
              factions: { type: 'array', items: { type: 'string' } },
              objects: { type: 'array', items: { type: 'string' } },
              locations: { type: 'array', items: { type: 'string' } },
              sourceRefs: { type: 'array', items: { type: 'string' } },
              biographyUsage: { type: 'array', items: BIOGRAPHY_USAGE_ITEM_SCHEMA },
            },
          },
        },
        required: ['passageId', 'replacements'],
      },
    },
    unresolved: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          passageId: { type: 'string' },
          quote: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['passageId', 'quote', 'reason'],
      },
    },
  },
  required: ['schema', 'requestId', 'patches', 'unresolved'],
};

const CANON_RECONCILE_PROPOSAL_V1_SCHEMA: JsonSchemaObject = {
  type: 'object',
  description: 'Complete eyon.canon.reconcile-proposal.v1 JSON object listing reconciliation decisions for affected Canon handles.',
  properties: {
    schema: { type: 'string', enum: ['eyon.canon.reconcile-proposal.v1'] },
    proposals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          target: { type: 'string' },
          decision: { type: 'string', enum: ['keep', 'reconnect', 'replace', 'retire', 'uncertain'] },
          sources: { type: 'array', items: { type: 'string' } },
          claim: { type: 'string' },
          inputs: { type: 'array', items: { type: 'string' } },
          via: { type: 'string' },
        },
        required: ['target', 'decision', 'sources'],
      },
    },
  },
  required: ['schema', 'proposals'],
};

const SCHEMA_REGISTRY: Record<string, JsonSchemaObject> = {
  'eyon.genealogy.v2': GENEALOGY_V2_SCHEMA,
  'eyon.genealogy.profile-topup.v1': GENEALOGY_PROFILE_TOPUP_V1_SCHEMA,
  'eyon.ruin.automatic-era.v1': RUIN_AUTOMATIC_ERA_V1_SCHEMA,
  'eyon.ruin.outlines.v1': RUIN_OUTLINES_V1_SCHEMA,
  'eyon.ruin.expansion.v1': RUIN_EXPANSION_V1_SCHEMA,
  'eyon.ruin.age-review.v1': RUIN_AGE_REVIEW_V1_SCHEMA,
  'eyon.ruin.cutoff-verdict.v1': RUIN_CUTOFF_VERDICT_V1_SCHEMA,
  'eyon.ruin-task.v1': RUIN_TASK_V1_SCHEMA,
  'eyon.biography.plan.v1': BIOGRAPHY_PLAN_V1_SCHEMA,
  'eyon.biography.passage.batch.v1': BIOGRAPHY_PASSAGE_BATCH_V1_SCHEMA,
  'eyon.biography.passage.v1': BIOGRAPHY_PASSAGE_V1_SCHEMA,
  'eyon.biography.continuity-patch.v1': BIOGRAPHY_CONTINUITY_PATCH_V1_SCHEMA,
  'eyon.butterfly.v1': BUTTERFLY_V1_SCHEMA,
  'eyon.canon.reconcile-proposal.v1': CANON_RECONCILE_PROPOSAL_V1_SCHEMA,
  'eyon.shixiang.v1': SHIXIANG_V1_SCHEMA,
  'eyon.shixiang.history-revision.v1': SHIXIANG_HISTORY_REVISION_V1_SCHEMA,
  'eyon.shixiang.person.v1': buildShixiangSchema('eyon.shixiang.person.v1', SHIXIANG_DOSSIER_SCHEMAS.person),
  'eyon.shixiang.item.v1': buildShixiangSchema('eyon.shixiang.item.v1', SHIXIANG_DOSSIER_SCHEMAS.item),
  'eyon.shixiang.custom.v1': buildShixiangSchema('eyon.shixiang.custom.v1', SHIXIANG_DOSSIER_SCHEMAS.custom),
  'eyon.shixiang.ritual.v1': buildShixiangSchema('eyon.shixiang.ritual.v1', SHIXIANG_DOSSIER_SCHEMAS.ritual),
  'eyon.shixiang.faith.v1': buildShixiangSchema('eyon.shixiang.faith.v1', SHIXIANG_DOSSIER_SCHEMAS.faith),
  'eyon.shixiang.organization.v1': buildShixiangSchema('eyon.shixiang.organization.v1', SHIXIANG_DOSSIER_SCHEMAS.organization),
  'eyon.shixiang.creature.v1': buildShixiangSchema('eyon.shixiang.creature.v1', SHIXIANG_DOSSIER_SCHEMAS.creature),
  'eyon.shixiang.place.v1': buildShixiangSchema('eyon.shixiang.place.v1', SHIXIANG_DOSSIER_SCHEMAS.place),
};

export const WORKBENCH_DOCUMENT_SCHEMA_IDS: readonly string[] = Object.keys(SCHEMA_REGISTRY);

export function resolveWorkbenchDocumentSchema(
  schemaId?: string,
): JsonSchemaObject | undefined {
  if (!schemaId) return undefined;
  return SCHEMA_REGISTRY[schemaId];
}

export function buildWorkbenchJsonTool(documentSchema?: JsonSchemaObject): Record<string, unknown> {
  const documentParam: JsonSchemaObject = documentSchema ?? {
    type: 'object',
    description: 'The complete JSON object itself (not a string) exactly matching the prompt contract.',
  };
  return {
    type: 'function',
    function: {
      name: WORKBENCH_JSON_TOOL_NAME,
      description: 'Submit the single JSON document required by the prompt contract.',
      parameters: {
        type: 'object',
        properties: {
          reasoning: {
            type: 'string',
            description: 'Optional brief self-check note in Simplified Chinese.',
          },
          document: documentParam,
          json_payload: {
            type: 'string',
            description: 'Compatibility path only: use this when a gateway rejects object parameters; put the complete JSON text here instead.',
          },
        },
        required: ['document'],
      },
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickNonEmptyString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

const ENVELOPE_WRAPPER_KEYS = ['document', 'result', 'output', 'response', 'data', 'payload'] as const;
export const ENVELOPE_AUXILIARY_KEYS = new Set<string>([
  'audit', '_audit', 'reasoning', 'think', 'thought', 'thoughts', 'analysis',
  'notes', 'note', 'comment', 'explanation', 'status', 'ok', 'message',
]);

function hasRecognizedDocumentKey(record: Record<string, unknown>): boolean {
  return 'schema' in record || 'nodes' in record || 'candidates' in record || 'candidate' in record
    || 'passages' in record || 'effect' in record || 'annals' in record || 'dossier' in record
    || 'history' in record || 'historyProse' in record || 'verdict' in record
    || 'profiles' in record || 'patches' in record || 'proposals' in record || 'translations' in record
    || ('era' in record && ('reason' in record || 'sourceRefs' in record))
    || (typeof record.error === 'string' && record.error.trim().length > 0 && Object.keys(record).length === 1);
}

function hasWrappedDocument(record: Record<string, unknown>, schemaId?: string, depth = 0): boolean {
  if ((schemaId && record.schema === schemaId) || hasRecognizedDocumentKey(record)) return true;
  if (depth >= 3) return false;
  const keys = Object.keys(record);
  return ENVELOPE_WRAPPER_KEYS.some(key => {
    const inner = record[key];
    if (!isRecord(inner)) return false;
    const onlyAuxSiblings = keys.every(other => other === key || ENVELOPE_AUXILIARY_KEYS.has(other.toLowerCase()));
    return onlyAuxSiblings && hasWrappedDocument(inner, schemaId, depth + 1);
  });
}

export function unwrapExtraEnvelope(
  obj: Record<string, unknown>,
  schemaId?: string,
): Record<string, unknown> {
  let current = obj;
  for (let depth = 0; depth < 4; depth++) {
    if (schemaId && current.schema === schemaId) return current;
    const keys = Object.keys(current);
    let next: Record<string, unknown> | undefined;
    for (const key of ENVELOPE_WRAPPER_KEYS) {
      const inner = current[key];
      if (!isRecord(inner)) continue;
      if (schemaId && inner.schema === schemaId) {
        next = inner;
        break;
      }
      const onlyAuxSiblings = !hasRecognizedDocumentKey(current)
        && keys.every(other => other === key || ENVELOPE_AUXILIARY_KEYS.has(other.toLowerCase()));
      if (onlyAuxSiblings && hasWrappedDocument(inner, schemaId)) {
        next = inner;
        break;
      }
    }
    if (!next) break;
    current = next;
  }
  return current;
}

/**
 * 翻译前无损形态归一化：在 proseTranslation 抓取路径前，把工具拆包残留的多余壳、
 * 扁平化的 profile 子键（personality / life_experience 等）归位，避免本可成立的字段漏进翻译链路。
 */
export function preNormalizeDraftForTranslation(
  raw: string,
  schemaId?: string,
  responseSelector?: JsonObjectSelector,
): string {
  let parsed: unknown;
  try {
    parsed = parseSingleJsonObject(raw, responseSelector);
  } catch {
    return raw;
  }
  if (!isRecord(parsed)) return raw;
  const unwrapped = unwrapExtraEnvelope(parsed, schemaId);
  let changed = unwrapped !== parsed;

  const isGenealogy = schemaId === 'eyon.genealogy.v2' || unwrapped.schema === 'eyon.genealogy.v2';
  if (isGenealogy && Array.isArray(unwrapped.nodes)) {
    const normalizedNodes = unwrapped.nodes.map(node => {
      if (!isRecord(node)) return node;
      const {
        personality: flatPersonality,
        character: flatCharacter,
        traits: flatTraits,
        lifeExperience: flatLifeExperience,
        life_experience: flatLifeExperienceSnake,
        experience: flatExperience,
        biography: flatBiography,
        bio: flatBio,
        ...rest
      } = node;
      const rawProfile = node.profile;
      const profileRecord = isRecord(rawProfile) ? rawProfile : {};
      const personality = pickNonEmptyString(
        profileRecord.personality,
        profileRecord.character,
        profileRecord.traits,
        profileRecord['性格'],
        flatPersonality,
        flatCharacter,
        flatTraits,
      );
      const lifeExperience = pickNonEmptyString(
        profileRecord.lifeExperience,
        profileRecord.life_experience,
        profileRecord.experience,
        profileRecord.biography,
        profileRecord.bio,
        profileRecord['经历'],
        profileRecord['生平'],
        flatLifeExperience,
        flatLifeExperienceSnake,
        flatExperience,
        flatBiography,
        flatBio,
        typeof rawProfile === 'string' ? rawProfile : '',
      );
      const hadFlat = flatPersonality !== undefined || flatCharacter !== undefined || flatTraits !== undefined
        || flatLifeExperience !== undefined || flatLifeExperienceSnake !== undefined
        || flatExperience !== undefined || flatBiography !== undefined || flatBio !== undefined;
      const profileChanged = hadFlat
        || typeof rawProfile === 'string'
        || !isRecord(rawProfile)
        || profileRecord.personality !== personality
        || profileRecord.lifeExperience !== lifeExperience;
      if (!profileChanged) return node;
      changed = true;
      return {
        ...rest,
        profile: {
          ...profileRecord,
          ...(personality ? { personality } : {}),
          ...(lifeExperience ? { lifeExperience } : {}),
        },
      };
    });
    if (changed) {
      return JSON.stringify({ ...unwrapped, nodes: normalizedNodes });
    }
  }
  return changed ? JSON.stringify(unwrapped) : raw;
}
