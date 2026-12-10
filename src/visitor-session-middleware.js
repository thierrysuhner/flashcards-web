import { randomUUID } from 'node:crypto';
import { VisitorRepository } from './visitor-repository.js';
import { VisitorRecord } from './visitor-record.js';

/**
 * Implements: UC-09
 */
export class VisitorSessionMiddleware {
  constructor(visitorRepository, cookieName = 'visitorId', cookieMaxAgeDays = 365) {
    this.cookieName = cookieName;
    this.cookieMaxAgeDays = cookieMaxAgeDays;
    this.visitorRepository = visitorRepository;
  }

  /**
   * Implements: UC-01, UC-02, UC-03, UC-04, UC-05, UC-06, UC-07, UC-08, UC-09, SC-01, SC-02, SC-03, SC-04, SC-05, SC-06, SC-07, SC-08, SC-09, REQ-011-AC1, REQ-011-AC2, REQ-012-AC2
   */
  resolveVisitor(request, response) {
    const cookies = request.cookies ?? {};
    const existingId = cookies[this.cookieName];

    if (existingId && this.visitorRepository.findById(existingId)) {
      return existingId;
    }

    const visitorId = randomUUID();
    this.visitorRepository.insert(visitorId);

    response.cookie(this.cookieName, visitorId, {
      httpOnly: true,
      maxAge: this.cookieMaxAgeDays * 24 * 60 * 60 * 1000,
      sameSite: 'lax',
      path: '/',
    });

    return visitorId;
  }
}