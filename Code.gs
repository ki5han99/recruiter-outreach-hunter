const LABEL_NAMES = {
  drafted: 'RecruiterOutreach-Drafted',
  sent: 'RecruiterOutreach-Sent',
};

const HUNTER_BASE_URL = 'https://api.hunter.io/v2';
const OUTREACH_STATE_KEY = 'OUTREACH_STATE_JSON';
const COMPANY_CURSOR_KEY = 'OUTREACH_COMPANY_CURSOR';
const SCHEDULED_TRIGGER_HANDLER = 'runScheduledRecruiterOutreach';
const SCHEDULED_SEND_TIMEZONE = 'America/New_York';
const SCHEDULED_SEND_HOUR = 9;
const DEFAULT_SAFE_SEND_CAP = 10;
const DEFAULT_SCHEDULED_CONTACT_CAP = 15;
const DEFAULT_MAX_CONTACTS_PER_COMPANY_PER_RUN = 2;
const SEND_DELAY_MS = 2000;

const DEFAULT_INTRO_TEMPLATE = [
  'Hi {{firstName}},',
  '',
  "I'm {{fullName}}, a {{targetRole}} with {{shortSummary}}.",
  '',
  "I'm currently exploring relevant opportunities and would be glad to connect if there's a fit{{companySuffix}}. I've attached my resume for reference.",
  '',
  'Best,',
  '{{fullName}}',
  '{{phoneNumber}}',
  '{{contactEmail}}',
  '{{linkedinUrl}}',
].join('\n');

const DEFAULT_SUBJECT_TEMPLATE = '{{fullName}} | {{targetRole}}';

function setupRecruiterOutreach() {
  ensureLabels_();

  const properties = PropertiesService.getScriptProperties();
  const existing = properties.getProperties();
  const defaults = {
    FULL_NAME: 'Sai Nanda Kishan Edimadakala',
    TARGET_ROLE: 'data engineer',
    SHORT_SUMMARY:
      'experience building scalable data pipelines, cloud data platforms, and analytics systems across AWS, Spark, Redshift, and GenAI workflows',
    CONTACT_EMAIL: 'edimadakala.kishan@gmail.com',
    PHONE_NUMBER: '+1 (945) 444-7666',
    LINKEDIN_URL: 'https://www.linkedin.com/in/sai-nanda-kishan-edimadakala/',
    PORTFOLIO_URL: '',
    RESUME_FILE_ID: 'PUT_GOOGLE_DRIVE_FILE_ID_HERE',
    DELIVERY_MODE: 'draft',
    HUNTER_API_KEY: 'PUT_HUNTER_API_KEY_HERE',
    TARGET_DOMAINS: 'microsoft.com,meta.com,fanduel.com,google.com,insightglobal.com,walmart.com,motionrecruitment.com',
    HUNTER_DEPARTMENTS: 'hr',
    HUNTER_EMAIL_TYPE: 'personal',
    HUNTER_SENIORITIES: 'senior,executive',
    MIN_CONFIDENCE: '85',
    MAX_CONTACTS_PER_DOMAIN: '10',
    MAX_CONTACTS_PER_RUN: '15',
    MAX_CONTACTS_PER_COMPANY_PER_RUN: String(DEFAULT_MAX_CONTACTS_PER_COMPANY_PER_RUN),
    MAX_SENDS_PER_RUN: String(DEFAULT_SAFE_SEND_CAP),
    SCHEDULED_MAX_CONTACTS_PER_RUN: String(DEFAULT_SCHEDULED_CONTACT_CAP),
    ALLOWED_VERIFICATION_STATUSES: 'valid',
    MIN_ACCEPT_ALL_SCORE: '90',
    RECRUITER_POSITION_KEYWORDS:
      'recruiter,recruiting,recruitment,talent acquisition,talent partner,talent sourcer,sourcer,staffing',
    DECISION_MAKER_POSITION_KEYWORDS:
      'hiring manager,data engineering manager,data platform manager,analytics engineering manager,head of data,head of data engineering,head of data platform,director of data,director of data engineering,director of data platform,vp data engineering,vice president of data engineering',
    DECISION_MAKER_ROLE_KEYWORDS: 'manager,head,director,vp,vice president',
    DECISION_MAKER_FUNCTION_KEYWORDS:
      'data engineering,data platform,analytics engineering,data warehouse,business intelligence,bi,etl,platform engineering,machine learning platform',
    BLOCKED_COMPANY_DOMAINS:
      'lensa.com,linkedin.com,indeed.com,greenhouse.io,workday.com,lever.co,smartrecruiters.com,breezy.hr,ashbyhq.com,wellfound.com',
    EMAIL_SUBJECT_TEMPLATE: DEFAULT_SUBJECT_TEMPLATE,
    INTRO_TEMPLATE: DEFAULT_INTRO_TEMPLATE,
  };

  Object.keys(defaults).forEach(function (key) {
    if (!existing[key]) {
      properties.setProperty(key, defaults[key]);
    }
  });

  if (!existing[OUTREACH_STATE_KEY]) {
    properties.setProperty(OUTREACH_STATE_KEY, '{}');
  }

  return 'Setup complete. Update Script Properties, run previewRecruiterContacts(), then installWeekdayMorningTrigger() when ready.';
}

function previewRecruiterContacts() {
  const config = getConfig_();
  const hunterAccount = ensureHunterSearchCapacity_(config);
  const result = collectRecruiterContacts_(config, { verifyMissing: false, preview: true });
  const selection = selectContactsForRun_(result.ready, config, { advanceCursor: false });
  const selected = selection.contacts;
  const plan = planDelivery_(selected, config);
  const preview = {
    deliveryMode: config.deliveryMode,
    domainCount: config.targetDomains.length,
    availableReadyCount: result.ready.length,
    selectedCount: selected.length,
    remainingDailyQuota: plan.remainingQuota,
    hunterSearchesRemaining: getHunterSearchesRemaining_(hunterAccount),
    hunterResetDate: hunterAccount ? hunterAccount.reset_date || '' : '',
    sendCount: plan.send.length,
    draftCount: plan.draft.length,
    send: plan.send.map(summarizeContact_),
    draft: plan.draft.map(summarizeContact_),
    skippedCount: result.skipped.length,
    skipped: result.skipped,
  };

  Logger.log(JSON.stringify(preview, null, 2));
  return JSON.stringify(preview, null, 2);
}

function previewRecruiterThreads() {
  return previewRecruiterContacts();
}

function runRecruiterOutreach() {
  return withOutreachLock_(function () {
    return executeRecruiterOutreach_(getConfig_());
  });
}

function runScheduledRecruiterOutreach() {
  return withOutreachLock_(function () {
    const config = getConfig_();

    if (config.deliveryMode !== 'send') {
      const message = 'Scheduled outreach skipped because DELIVERY_MODE is not set to "send".';
      Logger.log(message);
      return message;
    }

    const scheduledConfig = copyConfig_(config);
    scheduledConfig.deliveryMode = 'send';
    scheduledConfig.maxContactsPerRun = Math.min(config.maxContactsPerRun, config.scheduledMaxContactsPerRun);

    return executeRecruiterOutreach_(scheduledConfig);
  });
}

function installDailyTrigger() {
  removeRecruiterOutreachTriggers();
  ScriptApp.newTrigger('runRecruiterOutreach').timeBased().everyDays(1).create();
  return 'Daily recruiter outreach trigger installed.';
}

function installHourlyTrigger() {
  removeRecruiterOutreachTriggers();
  ScriptApp.newTrigger('runRecruiterOutreach').timeBased().everyHours(1).create();
  return 'Hourly recruiter outreach trigger installed.';
}

function installWeekdayMorningTrigger() {
  const weekdays = [
    ScriptApp.WeekDay.MONDAY,
    ScriptApp.WeekDay.TUESDAY,
    ScriptApp.WeekDay.WEDNESDAY,
    ScriptApp.WeekDay.THURSDAY,
    ScriptApp.WeekDay.FRIDAY,
  ];

  removeRecruiterOutreachTriggers();
  weekdays.forEach(function (weekday) {
    ScriptApp.newTrigger(SCHEDULED_TRIGGER_HANDLER)
      .timeBased()
      .inTimezone(SCHEDULED_SEND_TIMEZONE)
      .onWeekDay(weekday)
      .atHour(SCHEDULED_SEND_HOUR)
      .nearMinute(0)
      .create();
  });

  return (
    'Weekday 9:00 AM America/New_York scheduled-send triggers installed. Scheduled runs send up to ' +
    DEFAULT_SAFE_SEND_CAP +
    ' emails per day by default, draft overflow up to ' +
    DEFAULT_SCHEDULED_CONTACT_CAP +
    ' selected contacts, spread sends across companies, and only send when DELIVERY_MODE is set to "send".'
  );
}

function removeRecruiterOutreachTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (
      trigger.getHandlerFunction() === 'runRecruiterOutreach' ||
      trigger.getHandlerFunction() === SCHEDULED_TRIGGER_HANDLER
    ) {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  return 'Recruiter outreach triggers removed.';
}

function executeRecruiterOutreach_(config) {
  const hunterAccount = ensureHunterSearchCapacity_(config);
  const result = collectRecruiterContacts_(config, { verifyMissing: true, preview: false });
  const selection = selectContactsForRun_(result.ready, config, { advanceCursor: true });
  const selectedContacts = selection.contacts;
  const deliveryPlan = planDelivery_(selectedContacts, config);
  const resumeBlob = DriveApp.getFileById(config.resumeFileId).getBlob();
  const labels = {
    drafted: GmailApp.getUserLabelByName(LABEL_NAMES.drafted),
    sent: GmailApp.getUserLabelByName(LABEL_NAMES.sent),
  };
  const state = loadOutreachState_();
  const processed = [];

  deliveryPlan.send
    .map(function (contact, index) {
      return { contact: contact, action: 'send', sendIndex: index };
    })
    .concat(
      deliveryPlan.draft.map(function (contact) {
        return { contact: contact, action: 'draft', sendIndex: -1 };
      })
    )
    .forEach(function (item) {
      const contact = item.contact;
      const action = item.action;
      const subject = buildSubject_(config, contact);
      const body = buildOutreachBody_(config, contact);
      const options = {
        attachments: [resumeBlob.copyBlob()],
        htmlBody: plainTextToHtml_(body),
        name: config.fullName,
      };

      if (action === 'send') {
        GmailApp.sendEmail(contact.email, subject, body, options);
        const threads = GmailApp.search('in:sent to:' + contact.email, 0, 1);
        if (threads.length) {
          threads[0].addLabel(labels.sent);
        }

        if (item.sendIndex < deliveryPlan.send.length - 1) {
          Utilities.sleep(SEND_DELAY_MS);
        }
      } else {
        const draft = GmailApp.createDraft(contact.email, subject, body, options);
        draft.getMessage().getThread().addLabel(labels.drafted);
      }

      state[contact.email] = {
        status: action,
        companyDomain: contact.companyDomain,
        companyName: contact.companyName,
        position: contact.position || '',
        verificationStatus: contact.verificationStatus || '',
        updatedAt: new Date().toISOString(),
      };

      processed.push({
        action: action,
        email: contact.email,
        fullName: contact.fullName,
        companyName: contact.companyName,
        position: contact.position,
        verificationStatus: contact.verificationStatus,
        confidence: contact.confidence,
      });
    });

  saveOutreachState_(state);

  const summary = {
    deliveryMode: config.deliveryMode,
    availableReadyCount: result.ready.length,
    selectedCount: selectedContacts.length,
    remainingDailyQuota: deliveryPlan.remainingQuota,
    hunterSearchesRemaining: getHunterSearchesRemaining_(hunterAccount),
    hunterResetDate: hunterAccount ? hunterAccount.reset_date || '' : '',
    sentCount: deliveryPlan.send.length,
    draftedCount: deliveryPlan.draft.length,
    processedCount: processed.length,
    skippedCount: result.skipped.length,
    processed: processed,
    skipped: result.skipped,
  };

  Logger.log(JSON.stringify(summary, null, 2));
  return JSON.stringify(summary, null, 2);
}

function withOutreachLock_(callback) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error('Another outreach run is already in progress.');
  }

  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function copyConfig_(config) {
  return JSON.parse(JSON.stringify(config));
}

function previewHunterAccountUsage() {
  const config = getConfig_();
  const account = fetchHunterAccountInfo_(config.hunterApiKey);
  const summary = {
    planName: account ? account.plan_name || '' : '',
    resetDate: account ? account.reset_date || '' : '',
    searchesUsed: getHunterSearchesUsed_(account),
    searchesLimit: getHunterSearchesLimit_(account),
    searchesRemaining: getHunterSearchesRemaining_(account),
    estimatedSearchesNeeded: estimateHunterDomainSearchCalls_(config),
  };

  Logger.log(JSON.stringify(summary, null, 2));
  return JSON.stringify(summary, null, 2);
}

function clearOutreachState() {
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty(OUTREACH_STATE_KEY, '{}');
  properties.deleteProperty(COMPANY_CURSOR_KEY);
  return 'Outreach state and company rotation cleared.';
}

function collectRecruiterContacts_(config, options) {
  const state = loadOutreachState_();
  const ready = [];
  const skipped = [];
  const seenEmails = {};

  config.targetDomains.forEach(function (domain) {
    if (config.blockedCompanyDomains.indexOf(domain) !== -1) {
      skipped.push({ companyDomain: domain, reason: 'blocked_company_domain' });
      return;
    }

    const records = fetchHunterContactsForDomain_(domain, config);
    records.forEach(function (record) {
      const normalizedEmail = normalizeEmail_(record.value || record.email || '');
      const contact = mapHunterRecordToContact_(record, domain);
      let reason = null;

      contact.targetType = getTargetType_(contact, config);

      if (!normalizedEmail) {
        reason = 'missing_email';
      } else if (seenEmails[normalizedEmail]) {
        reason = 'duplicate_in_results';
      } else if (state[normalizedEmail]) {
        reason = 'already_processed';
      } else if (!contact.targetType) {
        reason = 'non_target_role';
      } else if (!passesPreVerificationGate_(contact, config)) {
        reason = 'below_min_confidence';
      }

      if (reason) {
        skipped.push(buildSkipRecord_(contact, reason));
        return;
      }

      if (options.verifyMissing) {
        hydrateVerificationStatus_(contact, config);
      } else {
        contact.verificationStatus = normalizeVerificationStatus_(contact.verificationStatus || '');
      }

      if (!passesVerificationGate_(contact, config)) {
        skipped.push(buildSkipRecord_(contact, 'verification_rejected'));
        return;
      }

      seenEmails[normalizedEmail] = true;
      ready.push(contact);
    });
  });

  return {
    ready: ready,
    skipped: skipped,
  };
}

function fetchHunterContactsForDomain_(domain, config) {
  const seen = {};
  const combined = [];
  const departmentFilters = uniqueList_(config.hunterDepartments.concat(['']));

  function mergeContacts_(department) {
    const params = {
      domain: domain,
      type: config.hunterEmailType,
      limit: String(config.maxContactsPerDomain),
    };

    if (department) {
      params.department = department;
    }

    const response = fetchHunterJson_('/domain-search', params, config.hunterApiKey);
    const emails = (((response || {}).data || {}).emails || []).slice(0, config.maxContactsPerDomain);

    emails.forEach(function (emailRecord) {
      const key = normalizeEmail_(emailRecord.value || emailRecord.email || '');
      if (!key || seen[key]) {
        return;
      }

      seen[key] = true;
      combined.push(emailRecord);
    });
  }

  for (let i = 0; i < departmentFilters.length; i += 1) {
    if (combined.length >= config.maxContactsPerDomain) {
      break;
    }

    mergeContacts_(departmentFilters[i]);
  }

  return combined;
}

function selectContactsForRun_(contacts, config, options) {
  const grouped = {};
  const companyOrder = [];
  const perCompanyCount = {};
  const selected = [];
  const selectionOptions = options || {};

  contacts.forEach(function (contact) {
    const key = contact.companyDomain || 'unknown';
    if (!grouped[key]) {
      grouped[key] = {
        recruiter: [],
        decision_maker: [],
      };
      companyOrder.push(key);
    }

    const targetType = contact.targetType || 'recruiter';
    if (!grouped[key][targetType]) {
      grouped[key][targetType] = [];
    }

    grouped[key][targetType].push(contact);
  });

  const companyCursor = loadCompanyCursor_();
  const rotatedCompanyOrder = rotateList_(companyOrder, companyCursor);

  while (selected.length < config.maxContactsPerRun) {
    let addedThisRound = false;

    rotatedCompanyOrder.forEach(function (companyDomain) {
      const buckets = grouped[companyDomain];
      if (!buckets || selected.length >= config.maxContactsPerRun) {
        return;
      }

      if ((perCompanyCount[companyDomain] || 0) >= config.maxContactsPerCompanyPerRun) {
        return;
      }

      const preferenceOrder = (perCompanyCount[companyDomain] || 0) % 2 === 0 ? ['decision_maker', 'recruiter'] : ['recruiter', 'decision_maker'];
      let nextContact = null;

      preferenceOrder.some(function (targetType) {
        const queue = buckets[targetType] || [];
        if (queue.length) {
          nextContact = queue.shift();
          return true;
        }
        return false;
      });

      if (!nextContact) {
        return;
      }

      selected.push(nextContact);
      perCompanyCount[companyDomain] = (perCompanyCount[companyDomain] || 0) + 1;
      addedThisRound = true;
    });

    if (!addedThisRound) {
      break;
    }
  }

  if (selectionOptions.advanceCursor && companyOrder.length) {
    saveCompanyCursor_(companyCursor + countSelectedCompanies_(selected));
  }

  return {
    contacts: selected,
    companyCursor: companyCursor,
    rotatedCompanyOrder: rotatedCompanyOrder,
  };
}

function countSelectedCompanies_(contacts) {
  const seen = {};
  let count = 0;

  (contacts || []).forEach(function (contact) {
    const key = contact.companyDomain || 'unknown';
    if (!seen[key]) {
      seen[key] = true;
      count += 1;
    }
  });

  return count;
}

function planDelivery_(contacts, config) {
  if (config.deliveryMode !== 'send') {
    return {
      send: [],
      draft: contacts.slice(),
      remainingQuota: null,
    };
  }

  const remainingQuota = MailApp.getRemainingDailyQuota();
  const sendLimit = Math.min(config.maxSendsPerRun, remainingQuota, contacts.length);
  return {
    send: contacts.slice(0, sendLimit),
    draft: contacts.slice(sendLimit),
    remainingQuota: remainingQuota,
  };
}

function fetchHunterJson_(path, params, apiKey) {
  const query = Object.keys(params || {})
    .filter(function (key) {
      return params[key] !== null && params[key] !== undefined && String(params[key]).trim() !== '';
    })
    .map(function (key) {
      return encodeURIComponent(key) + '=' + encodeURIComponent(String(params[key]));
    })
    .concat('api_key=' + encodeURIComponent(apiKey))
    .join('&');

  const response = UrlFetchApp.fetch(HUNTER_BASE_URL + path + '?' + query, {
    method: 'get',
    muteHttpExceptions: true,
  });
  const statusCode = response.getResponseCode();
  const rawText = response.getContentText() || '{}';
  const payload = safeJsonParse_(rawText, {});

  if (statusCode >= 300) {
    throw buildHunterApiError_(statusCode, payload, rawText, apiKey);
  }

  return payload;
}

function buildHunterApiError_(statusCode, payload, rawText, apiKey) {
  const baseMessage = formatHunterErrorPayload_(payload, rawText);

  if (statusCode === 429) {
    const account = fetchHunterAccountInfo_(apiKey);
    const searchesRemaining = getHunterSearchesRemaining_(account);
    const resetDate = account ? account.reset_date || 'unknown' : 'unknown';
    return new Error(
      'Hunter usage limit reached (429). Searches remaining: ' +
        searchesRemaining +
        '. Reset date: ' +
        resetDate +
        '. Reduce TARGET_DOMAINS or wait for your Hunter quota to reset. Details: ' +
        baseMessage
    );
  }

  return new Error('Hunter API request failed (' + statusCode + '): ' + baseMessage);
}

function formatHunterErrorPayload_(payload, rawText) {
  const errors = Array.isArray((payload || {}).errors) ? payload.errors : [];
  if (errors.length) {
    return errors
      .map(function (error) {
        return [error.id || '', error.details || error.message || ''].filter(Boolean).join(': ');
      })
      .join('; ');
  }

  return (payload && payload.error) || rawText;
}

function fetchHunterAccountInfo_(apiKey) {
  const response = UrlFetchApp.fetch(HUNTER_BASE_URL + '/account?api_key=' + encodeURIComponent(apiKey), {
    method: 'get',
    muteHttpExceptions: true,
  });
  const statusCode = response.getResponseCode();
  if (statusCode >= 300) {
    return null;
  }

  const payload = safeJsonParse_(response.getContentText() || '{}', {});
  return (payload || {}).data || null;
}

function getHunterSearchesUsed_(account) {
  if (!account || !account.requests || !account.requests.searches) {
    return null;
  }

  const used = Number(account.requests.searches.used);
  return Number.isFinite(used) ? used : null;
}

function getHunterSearchesLimit_(account) {
  if (!account || !account.requests || !account.requests.searches) {
    return null;
  }

  const limit = Number(account.requests.searches.available);
  return Number.isFinite(limit) ? limit : null;
}

function getHunterSearchesRemaining_(account) {
  const used = getHunterSearchesUsed_(account);
  const limit = getHunterSearchesLimit_(account);

  if (limit === null) {
    return null;
  }

  if (used === null) {
    return limit;
  }

  return Math.max(0, limit - used);
}

function estimateHunterDomainSearchCalls_(config) {
  const departmentFilters = uniqueList_(config.hunterDepartments.concat(['']));
  return config.targetDomains.length * Math.max(1, departmentFilters.length);
}

function ensureHunterSearchCapacity_(config) {
  const account = fetchHunterAccountInfo_(config.hunterApiKey);
  const remaining = getHunterSearchesRemaining_(account);
  const estimatedCalls = estimateHunterDomainSearchCalls_(config);

  if (remaining !== null && remaining < estimatedCalls) {
    throw new Error(
      'Hunter does not have enough searches remaining for this run. Searches remaining: ' +
        remaining +
        '. Estimated searches needed: ' +
        estimatedCalls +
        '. Reset date: ' +
        (account && account.reset_date ? account.reset_date : 'unknown') +
        '. Reduce TARGET_DOMAINS or wait for your Hunter quota to reset.'
    );
  }

  return account;
}

function mapHunterRecordToContact_(record, domain) {
  const verification = record.verification || {};
  const fullName = normalizeFullName_(record.first_name, record.last_name, record.value || record.email || '');

  return {
    email: normalizeEmail_(record.value || record.email || ''),
    firstName: record.first_name || getFirstName_('', record.value || record.email || ''),
    lastName: record.last_name || '',
    fullName: fullName,
    position: record.position || record.position_raw || '',
    department: record.department || '',
    seniority: record.seniority || '',
    type: record.type || '',
    confidence: Number(record.confidence || 0),
    companyDomain: normalizeDomain_(domain),
    companyName: deriveCompanyName_(domain, record),
    linkedinUrl: record.linkedin || '',
    verificationStatus: normalizeVerificationStatus_(verification.status || ''),
    verificationDate: verification.date || '',
    sourceCount: Array.isArray(record.sources) ? record.sources.length : 0,
  };
}

function hydrateVerificationStatus_(contact, config) {
  if (contact.verificationStatus) {
    return contact;
  }

  const response = fetchHunterJson_('/email-verifier', { email: contact.email }, config.hunterApiKey);
  const data = (response || {}).data || {};

  contact.verificationStatus = normalizeVerificationStatus_(data.status || '');
  contact.verificationScore = Number(data.score || 0);
  contact.acceptAll = Boolean(data.accept_all);
  contact.webmail = Boolean(data.webmail);
  contact.disposable = Boolean(data.disposable);
  return contact;
}

function getTargetType_(contact, config) {
  const haystack = String(contact.position || '').toLowerCase();
  if (!haystack) {
    return '';
  }

  if (containsAnyKeyword_(haystack, config.recruiterPositionKeywords)) {
    return 'recruiter';
  }

  if (containsAnyKeyword_(haystack, config.decisionMakerPositionKeywords)) {
    return 'decision_maker';
  }

  if (containsAnyKeyword_(haystack, config.decisionMakerRoleKeywords) && containsAnyKeyword_(haystack, config.decisionMakerFunctionKeywords)) {
    return 'decision_maker';
  }

  return '';
}

function passesRoleFilter_(contact, config) {
  return Boolean(getTargetType_(contact, config));
}

function passesPreVerificationGate_(contact, config) {
  if (contact.verificationStatus === 'valid') {
    return true;
  }

  return Number(contact.confidence || 0) >= config.minConfidence;
}

function passesVerificationGate_(contact, config) {
  const status = normalizeVerificationStatus_(contact.verificationStatus || '');

  if (!status) {
    return Number(contact.confidence || 0) >= config.minConfidence;
  }

  if (config.allowedVerificationStatuses.indexOf(status) !== -1) {
    return true;
  }

  if (status === 'accept_all') {
    return (
      config.allowedVerificationStatuses.indexOf('accept_all') !== -1 &&
      Number(contact.verificationScore || contact.confidence || 0) >= config.minAcceptAllScore
    );
  }

  return false;
}

function buildSubject_(config, contact) {
  return renderTemplate_(config.emailSubjectTemplate, {
    fullName: config.fullName,
    targetRole: config.targetRole,
    companyName: contact.companyName,
    companyDomain: contact.companyDomain,
    firstName: contact.firstName || 'there',
  }).trim();
}

function buildOutreachBody_(config, contact) {
  const rendered = renderTemplate_(config.introTemplate, {
    firstName: contact.firstName || 'there',
    fullName: config.fullName,
    targetRole: config.targetRole,
    shortSummary: config.shortSummary,
    companySuffix: contact.companyName ? ' at ' + contact.companyName : '',
    companyName: contact.companyName,
    companyDomain: contact.companyDomain,
    phoneNumber: config.phoneNumber,
    contactEmail: config.contactEmail,
    linkedinUrl: config.linkedinUrl,
    portfolioUrl: config.portfolioUrl,
  });

  return normalizeBlankLines_(rendered);
}

function summarizeContact_(contact) {
  return {
    email: contact.email,
    fullName: contact.fullName,
    firstName: contact.firstName,
    companyName: contact.companyName,
    companyDomain: contact.companyDomain,
    position: contact.position,
    department: contact.department,
    seniority: contact.seniority,
    type: contact.type,
    confidence: contact.confidence,
    verificationStatus: contact.verificationStatus || 'unverified',
    targetType: contact.targetType || '',
  };
}

function buildSkipRecord_(contact, reason) {
  return {
    email: contact.email || '',
    fullName: contact.fullName || '',
    companyName: contact.companyName || '',
    companyDomain: contact.companyDomain || '',
    position: contact.position || '',
    verificationStatus: contact.verificationStatus || '',
    confidence: contact.confidence || 0,
    reason: reason,
  };
}

function getConfig_() {
  ensureLabels_();

  const properties = PropertiesService.getScriptProperties().getProperties();
  const config = {
    fullName: getRequiredProperty_(properties, 'FULL_NAME'),
    targetRole: getRequiredProperty_(properties, 'TARGET_ROLE'),
    shortSummary: getRequiredProperty_(properties, 'SHORT_SUMMARY'),
    contactEmail: getRequiredProperty_(properties, 'CONTACT_EMAIL'),
    phoneNumber: properties.PHONE_NUMBER || '',
    linkedinUrl: properties.LINKEDIN_URL || '',
    portfolioUrl: properties.PORTFOLIO_URL || '',
    resumeFileId: getRequiredProperty_(properties, 'RESUME_FILE_ID'),
    deliveryMode: (properties.DELIVERY_MODE || 'draft').toLowerCase(),
    hunterApiKey: getRequiredProperty_(properties, 'HUNTER_API_KEY'),
    targetDomains: parseDomainList_(getRequiredProperty_(properties, 'TARGET_DOMAINS')),
    hunterDepartments: parseCsv_(properties.HUNTER_DEPARTMENTS || properties.HUNTER_DEPARTMENT || 'hr'),
    hunterEmailType: (properties.HUNTER_EMAIL_TYPE || 'personal').trim(),
    hunterSeniorities: parseCsv_(properties.HUNTER_SENIORITIES || 'senior,executive'),
    minConfidence: parsePositiveInt_(properties.MIN_CONFIDENCE || '85', 'MIN_CONFIDENCE'),
    maxContactsPerDomain: parsePositiveInt_(properties.MAX_CONTACTS_PER_DOMAIN || '10', 'MAX_CONTACTS_PER_DOMAIN'),
    maxContactsPerRun: parsePositiveInt_(properties.MAX_CONTACTS_PER_RUN || '15', 'MAX_CONTACTS_PER_RUN'),
    maxContactsPerCompanyPerRun: parsePositiveInt_(
      properties.MAX_CONTACTS_PER_COMPANY_PER_RUN || String(DEFAULT_MAX_CONTACTS_PER_COMPANY_PER_RUN),
      'MAX_CONTACTS_PER_COMPANY_PER_RUN'
    ),
    maxSendsPerRun: parsePositiveInt_(properties.MAX_SENDS_PER_RUN || String(DEFAULT_SAFE_SEND_CAP), 'MAX_SENDS_PER_RUN'),
    scheduledMaxContactsPerRun: parsePositiveInt_(
      properties.SCHEDULED_MAX_CONTACTS_PER_RUN || properties.MAX_CONTACTS_PER_RUN || String(DEFAULT_SCHEDULED_CONTACT_CAP),
      'SCHEDULED_MAX_CONTACTS_PER_RUN'
    ),
    allowedVerificationStatuses: parseCsv_(properties.ALLOWED_VERIFICATION_STATUSES || 'valid').map(normalizeVerificationStatus_),
    minAcceptAllScore: parsePositiveInt_(properties.MIN_ACCEPT_ALL_SCORE || '90', 'MIN_ACCEPT_ALL_SCORE'),
    recruiterPositionKeywords: parseCsv_(
      properties.RECRUITER_POSITION_KEYWORDS ||
        'recruiter,recruiting,recruitment,talent acquisition,talent partner,talent sourcer,sourcer,staffing'
    ),
    decisionMakerPositionKeywords: parseCsv_(
      properties.DECISION_MAKER_POSITION_KEYWORDS ||
        'hiring manager,data engineering manager,data platform manager,analytics engineering manager,head of data,head of data engineering,head of data platform,director of data,director of data engineering,director of data platform,vp data engineering,vice president of data engineering'
    ),
    decisionMakerRoleKeywords: parseCsv_(properties.DECISION_MAKER_ROLE_KEYWORDS || 'manager,head,director,vp,vice president'),
    decisionMakerFunctionKeywords: parseCsv_(
      properties.DECISION_MAKER_FUNCTION_KEYWORDS ||
        'data engineering,data platform,analytics engineering,data warehouse,business intelligence,bi,etl,platform engineering,machine learning platform'
    ),
    blockedCompanyDomains: parseCsv_(properties.BLOCKED_COMPANY_DOMAINS || '').map(normalizeDomain_),
    emailSubjectTemplate: decodeScriptPropertyText_(properties.EMAIL_SUBJECT_TEMPLATE || DEFAULT_SUBJECT_TEMPLATE),
    introTemplate: decodeScriptPropertyText_(properties.INTRO_TEMPLATE || DEFAULT_INTRO_TEMPLATE),
  };

  validateConfig_(config);
  return config;
}

function validateConfig_(config) {
  if (config.resumeFileId === 'PUT_GOOGLE_DRIVE_FILE_ID_HERE') {
    throw new Error('Set RESUME_FILE_ID to the Google Drive file ID for your resume.');
  }

  if (config.hunterApiKey === 'PUT_HUNTER_API_KEY_HERE') {
    throw new Error('Set HUNTER_API_KEY before running outreach.');
  }

  if (config.targetDomains.length === 0) {
    throw new Error('Set TARGET_DOMAINS to one or more company domains.');
  }

  if (['draft', 'send'].indexOf(config.deliveryMode) === -1) {
    throw new Error('DELIVERY_MODE must be either "draft" or "send".');
  }
}

function ensureLabels_() {
  Object.keys(LABEL_NAMES).forEach(function (key) {
    if (!GmailApp.getUserLabelByName(LABEL_NAMES[key])) {
      GmailApp.createLabel(LABEL_NAMES[key]);
    }
  });
}

function loadOutreachState_() {
  const raw = PropertiesService.getScriptProperties().getProperty(OUTREACH_STATE_KEY) || '{}';
  return safeJsonParse_(raw, {});
}

function saveOutreachState_(state) {
  PropertiesService.getScriptProperties().setProperty(OUTREACH_STATE_KEY, JSON.stringify(state || {}));
}

function deriveCompanyName_(domain, record) {
  const companyName =
    record.organization ||
    record.company ||
    record.company_name ||
    deriveCompanyFromDomain_(domain);
  return companyName;
}

function deriveCompanyFromDomain_(domain) {
  const normalized = normalizeDomain_(domain);
  const stem = normalized.split('.')[0] || '';
  return stem
    .split(/[-_]/)
    .filter(Boolean)
    .map(function (segment) {
      return segment.charAt(0).toUpperCase() + segment.slice(1);
    })
    .join(' ');
}

function normalizeFullName_(firstName, lastName, email) {
  const fullName = [firstName || '', lastName || ''].join(' ').trim();
  return fullName || getFirstName_('', email);
}

function getFirstName_(name, email) {
  const candidate = String(name || '')
    .split(/[\s,]+/)
    .filter(Boolean)[0];

  if (candidate && /^[A-Za-z][A-Za-z.'-]{0,39}$/.test(candidate)) {
    return candidate;
  }

  const emailStem = String(email || '').split('@')[0];
  const sanitized = emailStem.split(/[._-]/).filter(Boolean)[0] || '';

  if (sanitized) {
    return sanitized.charAt(0).toUpperCase() + sanitized.slice(1);
  }

  return 'there';
}

function normalizeEmail_(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeDomain_(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
}

function normalizeVerificationStatus_(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

  if (normalized === 'deliverable') {
    return 'valid';
  }

  return normalized;
}

function parseDomainList_(value) {
  return String(value || '')
    .split(/[\n,]/)
    .map(function (item) {
      return normalizeDomain_(item);
    })
    .filter(Boolean);
}

function renderTemplate_(template, variables) {
  let rendered = template;

  Object.keys(variables).forEach(function (key) {
    const value = variables[key] || '';
    rendered = rendered.replace(new RegExp('{{' + key + '}}', 'g'), value);
  });

  return rendered;
}

function normalizeBlankLines_(value) {
  const lines = String(value)
    .split('\n')
    .map(function (line) {
      return line.replace(/\s+$/, '');
    });
  const normalized = [];

  lines.forEach(function (line) {
    if (line === '' && normalized[normalized.length - 1] === '') {
      return;
    }

    normalized.push(line);
  });

  return normalized.join('\n').trim();
}

function plainTextToHtml_(value) {
  return normalizeBlankLines_(value)
    .split('\n')
    .map(function (line) {
      return escapeHtml_(line);
    })
    .join('<br>');
}

function escapeHtml_(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseCsv_(value) {
  return String(value || '')
    .split(',')
    .map(function (item) {
      return item.trim();
    })
    .filter(Boolean);
}

function uniqueList_(items) {
  const seen = {};
  return (items || []).filter(function (item) {
    const key = String(item || '').trim().toLowerCase();
    if (seen[key]) {
      return false;
    }
    seen[key] = true;
    return true;
  });
}

function containsAnyKeyword_(haystack, keywords) {
  return (keywords || []).some(function (keyword) {
    return keyword && haystack.indexOf(String(keyword).toLowerCase()) !== -1;
  });
}

function decodeScriptPropertyText_(value) {
  return String(value || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t');
}

function loadCompanyCursor_() {
  const raw = PropertiesService.getScriptProperties().getProperty(COMPANY_CURSOR_KEY) || '0';
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return 0;
  }

  return parsed;
}

function saveCompanyCursor_(value) {
  const normalized = Math.max(0, Number(value) || 0);
  PropertiesService.getScriptProperties().setProperty(COMPANY_CURSOR_KEY, String(normalized));
}

function rotateList_(items, startIndex) {
  const list = (items || []).slice();
  if (!list.length) {
    return list;
  }

  const offset = ((startIndex % list.length) + list.length) % list.length;
  return list.slice(offset).concat(list.slice(0, offset));
}

function safeJsonParse_(value, fallback) {
  try {
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

function getRequiredProperty_(properties, key) {
  const value = properties[key];
  if (!value) {
    throw new Error('Missing script property: ' + key);
  }

  return value.trim();
}

function parsePositiveInt_(value, key) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(key + ' must be a positive integer.');
  }

  return parsed;
}
