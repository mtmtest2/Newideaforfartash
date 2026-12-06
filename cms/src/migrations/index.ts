import * as migration_20261206_110000_class_group_moderation from './20261206_110000_class_group_moderation';
import * as migration_20261206_100000_teacher_introductions from './20261206_100000_teacher_introductions';
import * as migration_20261206_090000_class_activity from './20261206_090000_class_activity';
import * as migration_20261206_080000_service_requests from './20261206_080000_service_requests';
import * as migration_20261127_165733_initial from './20261127_165733_initial';
import * as migration_20261127_165910_home_section_tags from './20261127_165910_home_section_tags';
import * as migration_20261127_170000_audit_append_only from './20261127_170000_audit_append_only';
import * as migration_20261127_214223_dashboard_review from './20261127_214223_dashboard_review';
import * as migration_20261127_214454_drop_visible_cards from './20261127_214454_drop_visible_cards';
import * as migration_20261127_222909_identity from './20261127_222909_identity';
import * as migration_20261128_192152_school from './20261128_192152_school';

import * as migration_20261206_070000_testimonials from './20261206_070000_testimonials';

export const migrations = [
  {
    up: migration_20261127_165733_initial.up,
    down: migration_20261127_165733_initial.down,
    name: '20261127_165733_initial',
  },
  {
    up: migration_20261127_165910_home_section_tags.up,
    down: migration_20261127_165910_home_section_tags.down,
    name: '20261127_165910_home_section_tags',
  },
  {
    up: migration_20261127_170000_audit_append_only.up,
    down: migration_20261127_170000_audit_append_only.down,
    name: '20261127_170000_audit_append_only',
  },
  {
    up: migration_20261127_214223_dashboard_review.up,
    down: migration_20261127_214223_dashboard_review.down,
    name: '20261127_214223_dashboard_review',
  },
  {
    up: migration_20261127_214454_drop_visible_cards.up,
    down: migration_20261127_214454_drop_visible_cards.down,
    name: '20261127_214454_drop_visible_cards',
  },
  {
    up: migration_20261127_222909_identity.up,
    down: migration_20261127_222909_identity.down,
    name: '20261127_222909_identity',
  },
  {
    up: migration_20261128_192152_school.up,
    down: migration_20261128_192152_school.down,
    name: '20261128_192152_school'
  },
  {
    up: migration_20261206_070000_testimonials.up,
    down: migration_20261206_070000_testimonials.down,
    name: '20261206_070000_testimonials',
  },
  {
    up: migration_20261206_080000_service_requests.up,
    down: migration_20261206_080000_service_requests.down,
    name: '20261206_080000_service_requests',
  },
  {
    up: migration_20261206_090000_class_activity.up,
    down: migration_20261206_090000_class_activity.down,
    name: '20261206_090000_class_activity',
  },
  {
    up: migration_20261206_100000_teacher_introductions.up,
    down: migration_20261206_100000_teacher_introductions.down,
    name: '20261206_100000_teacher_introductions',
  },
  {
    up: migration_20261206_110000_class_group_moderation.up,
    down: migration_20261206_110000_class_group_moderation.down,
    name: '20261206_110000_class_group_moderation',
  },
];
