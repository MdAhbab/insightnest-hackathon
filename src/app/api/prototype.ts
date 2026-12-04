// An explicit, browser-only adapter (opt-in via VITE_PROTOTYPE_MODE=true). Default is live backend API.
export const PROTOTYPE_MODE = import.meta.env.VITE_PROTOTYPE_MODE === "true";
export const PROTOTYPE_AUTH_KEY = "insightnest.prototype.auth";
const DATA_KEY = "insightnest.prototype.data.v1";
const day = 86400000;
const date = (offset: number) => new Date(Date.now() + offset * day).toISOString();
type Row = { id: number; [key: string]: any };

export const demoPeople: Row[] = [
  { id: 1, fullName: "Maya Rahman", email: "maya@example.test", roles: ["LEARNER"], institution: "University of Dhaka", field: "Machine learning", bio: "Exploring responsible machine learning for climate and public health.", initials: "MR" },
  { id: 7, fullName: "Dr. Sara Ahmed", email: "sara@example.test", roles: ["FACULTY"], institution: "University of Cambridge", field: "Artificial intelligence", bio: "Researching trustworthy machine learning and its applications in agriculture.", initials: "SA" },
  { id: 8, fullName: "Dr. James Chen", email: "james@example.test", roles: ["FACULTY"], institution: "ETH Zürich", field: "Climate science", bio: "Connecting environmental sensing, data science, and climate resilience.", initials: "JC" },
  { id: 9, fullName: "Dr. Elena Rossi", email: "elena@example.test", roles: ["FACULTY"], institution: "University of Oxford", field: "Public health", bio: "Building equitable systems for global public health.", initials: "ER" },
  { id: 10, fullName: "Alex Morgan", email: "alex@example.test", roles: ["UNIVERSITY_REP"], institution: "University of Cambridge", representedUniversityId: 1, representedUniversityName: "University of Cambridge", initials: "AM" },
  { id: 11, fullName: "Noor Hassan", email: "noor@example.test", roles: ["ADMIN"], institution: "InsightNest", initials: "NH" },
  { id: 12, fullName: "Dr. Arif Chowdhury", email: "arif@example.test", roles: ["FUNDER"], institution: "Horizon Science Trust", initials: "AC" },
];

export const demoUniversities: Row[] = [
  { id: 1, name: "University of Cambridge", city: "Cambridge", country: "United Kingdom", ranking: 2, foundedYear: 1209, tags: ["Research", "Engineering"], description: "Sample institution profile for exploring programs, research, and scholarships.", website: "https://www.cam.ac.uk" },
  { id: 2, name: "ETH Zürich", city: "Zürich", country: "Switzerland", ranking: 7, foundedYear: 1855, tags: ["Technology", "Climate"], description: "Sample profile featuring engineering and environmental research.", website: "https://ethz.ch" },
  { id: 3, name: "University of Oxford", city: "Oxford", country: "United Kingdom", ranking: 1, foundedYear: 1096, tags: ["Medicine", "Public health"], description: "Sample profile for interdisciplinary study and research.", website: "https://www.ox.ac.uk" },
  { id: 4, name: "National University of Singapore", city: "Singapore", country: "Singapore", ranking: 8, foundedYear: 1905, tags: ["Computing", "Research"], description: "Sample profile for computing and data science opportunities.", website: "https://nus.edu.sg" },
];

export const demoProjects: Row[] = [
  { id: 1, title: "Machine learning for climate-resilient agriculture", field: "Artificial intelligence", institution: "University of Cambridge", createdBy: demoPeople[1], tags: "Machine learning, Agriculture, Python", description: "Build interpretable models for crop health using satellite and field data.", requiredSkills: "Python, statistics, and an interest in responsible AI.", lab: "Applied Intelligence Lab", openings: 3, deadline: date(18), status: "OPEN" },
  { id: 2, title: "Mapping urban heat with satellite intelligence", field: "Climate science", institution: "ETH Zürich", createdBy: demoPeople[2], tags: "Remote sensing, Climate, GIS", description: "Turn earth-observation data into tools for cooler, more resilient cities.", requiredSkills: "GIS, Python, and spatial analysis.", lab: "Earth Systems Lab", openings: 2, deadline: date(26), status: "OPEN" },
  { id: 3, title: "Equitable access to digital healthcare", field: "Public health", institution: "University of Oxford", createdBy: demoPeople[3], tags: "Health equity, Data science, Policy", description: "Investigate how digital health services can better reach underserved communities.", requiredSkills: "Research methods, data analysis, and communication.", lab: "Population Health Group", openings: 2, deadline: date(12), status: "OPEN" },
  { id: 4, title: "Explainable AI for early disease detection", field: "Artificial intelligence", institution: "University of Cambridge", createdBy: demoPeople[1], tags: "Explainable AI, Healthcare, PyTorch", description: "Explore transparent decision support for medical imaging.", requiredSkills: "Python and deep learning fundamentals.", lab: "Applied Intelligence Lab", openings: 1, deadline: date(32), status: "OPEN" },
  { id: 5, title: "Low-cost sensors for water quality", field: "Climate science", institution: "ETH Zürich", createdBy: demoPeople[2], tags: "IoT, Sustainability, Sensors", description: "Prototype accessible sensing for community-led environmental monitoring.", requiredSkills: "Electronics or environmental data analysis.", lab: "Earth Systems Lab", openings: 2, deadline: date(40), status: "OPEN" },
  { id: 6, title: "Community-led public health interventions", field: "Public health", institution: "University of Oxford", createdBy: demoPeople[3], tags: "Public health, Mixed methods", description: "Evaluate community partnerships in preventative healthcare.", requiredSkills: "Qualitative research and public health.", lab: "Population Health Group", openings: 0, deadline: date(-4), status: "CLOSED" },
].map((r, i) => ({ ...r, createdAt: date(-i * 3 - 1), pi: r.createdBy.fullName }));

export const demoScholarships: Row[] = [
  { id: 1, title: "Global Research Fellowship", funder: "Horizon Academic Foundation", level: "PhD", region: "United Kingdom", amount: 28000, currency: "GBP", deadline: date(12) },
  { id: 2, title: "Future in Data Science Award", funder: "Open Knowledge Trust", level: "Masters", region: "Switzerland", amount: 18000, currency: "CHF", deadline: date(23) },
  { id: 3, title: "Women in STEM Scholarship", funder: "Next Generation Foundation", level: "Masters", region: "Singapore", amount: 20000, currency: "SGD", deadline: date(8) },
  { id: 4, title: "Climate Research Studentship", funder: "Planet Research Fund", level: "PhD", region: "United Kingdom", amount: 24000, currency: "GBP", deadline: date(35) },
].map(s => ({ ...s, description: "Fictional award for exploring the scholarship application experience.", eligibility: "Relevant undergraduate degree and a short research statement. Sample requirements only.", createdAt: date(-10) }));

const programs: Row[] = [
  ["MPhil in Machine Learning", "Masters", "Computer Science", 0],
  ["MSc Environmental Data Science", "Masters", "Environmental Science", 1],
  ["DPhil in Population Health", "PhD", "Public Health", 2],
  ["MSc in Computer Science", "Masters", "Computer Science", 3],
].map(([name, type, department, u], i) => ({ id: i + 1, name, type, department, university: demoUniversities[Number(u)], description: "A fictional program listing for the InsightNest prototype.", duration: "2 years", tuition: "See institution requirements", applicationDeadline: date(20 + i * 7), createdAt: date(-15) }));
const resources: Row[] = [
  ["A practical guide to research proposals", "Research methods", "Dr. Sara Ahmed", 24],
  ["Interpretable machine learning: reading notes", "Artificial intelligence", "Dr. James Chen", 36],
  ["Climate datasets: a field guide", "Climate science", "Dr. James Chen", 18],
  ["Designing ethical health research", "Public health", "Dr. Elena Rossi", 28],
].map(([title, field, author, pages], i) => ({ id: i + 1, title, field, author, pages, year: 2026, resourceType: "PDF", fileName: `sample-resource-${i + 1}.pdf`, fileSize: 1200000 + i * 250000, publicAccess: true, description: "Illustrative resource metadata. Downloads contain a clearly labeled demo document, not a real publication.", uploader: demoPeople[1], createdAt: date(-i - 2) }));
const webinars: Row[] = [
  ["From research interest to PhD proposal", 3, 1],
  ["A practical introduction to climate data", 7, 2],
  ["Finding your first research collaborator", 12, 3],
].map(([title, days, p], i) => ({ id: i + 1, title, scheduledAt: date(Number(days)), durationMinutes: 60, status: "SCHEDULED", host: demoPeople[Number(p)], speakerAffiliation: demoPeople[Number(p)].institution, description: "Fictional webinar. Registration is a local prototype action; no meeting or email is created.", createdAt: date(-8) }));

const defaultScholarlyProfile = {
  id: 1,
  academicTitle: "Graduate Research Scholar",
  institution: "University of Dhaka",
  department: "Computer Science",
  orcidId: "0000-0002-1825-0097",
  googleScholarUrl: "",
  githubUrl: "",
  websiteUrl: "",
  linkedInUrl: "",
  acceptingStudents: true,
  intakeNote: "Open to Fall 2027 collaborations",
  officeHours: "Tue & Thu 14:00-15:30 UTC",
  hIndex: 6,
  citationsCount: 142,
  funderOrganization: "Horizon Science Trust",
  funderFocusAreas: "Climate resilience, Interpretable AI",
  funderTicketRange: "$2,500 - $25,000",
  bio: "Exploring responsible machine learning for climate and public health.",
};

const defaultPreferences = {
  id: 1,
  inAppNotifications: true,
  sentinelEnabled: true,
  sentinelHorizonDays: 14,
  digestCadence: "WEEKLY",
  notifyDirectMessages: true,
  notifyApplicationUpdates: true,
  notifyCommunityActivity: true,
  profileVisibility: "PUBLIC",
  showInCommunityDirectory: true,
  allowDirectMessages: "ANYONE",
  autoFillApplications: true,
  defaultStatementTemplate: "",
  counsellorStyle: "ACADEMIC",
  defaultAnonymousPledge: false,
};

const initial = () => ({
  universities: demoUniversities, programs, scholarships: demoScholarships, projects: demoProjects, resources, webinars,
  programApps: [0, 1, 2].map((n, i) => ({ id: i + 1, program: programs[n], learner: demoPeople[0], status: ["PENDING", "APPROVED", "NEEDS_INFO"][i], createdAt: date(-i * 2 - 1), statementOfPurpose: "I would like to explore research at the intersection of AI and sustainable development." })),
  scholarshipApps: [{ id: 1, scholarship: demoScholarships[0], status: "PENDING", createdAt: date(-5), personalStatement: "Sample application statement.", learner: demoPeople[0] }],
  requests: [0, 1, 3].map((p, i) => ({ id: i + 1, project: demoProjects[p], requester: demoPeople[0], message: "I am interested in contributing my Python and data analysis skills to this project.", skills: "Python, research methods", status: i === 2 ? "APPROVED" : "PENDING", createdAt: date(-i - 1) })),
  saved: [
    { id: 1, itemType: "RESEARCH_PROJECT", itemId: 1, title: demoProjects[0].title, subtitle: demoProjects[0].institution, deadline: demoProjects[0].deadline?.slice(0, 10), route: "#/research/1", createdAt: date(-1) },
    { id: 2, itemType: "SCHOLARSHIP", itemId: 1, title: demoScholarships[0].title, subtitle: demoScholarships[0].funder, deadline: demoScholarships[0].deadline?.slice(0, 10), route: "#/scholarships/1", createdAt: date(-2) },
    { id: 3, itemType: "UNIVERSITY", itemId: 2, title: demoUniversities[1].name, subtitle: `${demoUniversities[1].city}, ${demoUniversities[1].country}`, route: "#/universities/2", createdAt: date(-3) },
    { id: 4, itemType: "PROGRAM", itemId: 1, title: programs[0].name, subtitle: programs[0].university?.name, deadline: programs[0].applicationDeadline?.slice(0, 10), route: "#/programs/1", createdAt: date(-4) },
  ],
  notifications: [
    { id: 1, title: "A new research connection", message: "Dr. Sara Ahmed has replied about your research interests.", readAt: null, createdAt: date(-1) },
    { id: 2, title: "Your next deadline", message: "The Women in STEM sample award closes soon.", readAt: null, createdAt: date(-2) },
    { id: 3, title: "Application update", message: "Your Environmental Data Science sample application was approved.", readAt: date(-2), createdAt: date(-3) },
  ],
  messages: [1, 2, 3].map((p, i) => ({ id: i + 1, subject: ["Research collaboration", "Climate data resources", "Your research proposal"][i], otherParty: demoPeople[p], unreadCount: i < 2 ? 1 : 0, lastMessageAt: date(-i), lastPreview: "Thank you for your interest. I’d be happy to discuss the project.", messages: [{ id: 1, sender: demoPeople[p], body: "Thank you for your interest. I’d be happy to discuss the project. What areas would you like to explore?", sentAt: date(-i), readByRecipient: false }] })),
  threads: [
    { id: 1, title: "What makes a strong first research proposal?", body: "I’m drafting my first proposal. How do you narrow a broad topic into a practical research question?", author: demoPeople[0], category: "Research and Publications", replyCount: 1, upvoteCount: 4, createdAt: date(-2) },
    { id: 2, title: "Open climate datasets for student projects", body: "Share your favorite openly accessible climate and remote-sensing datasets.", author: demoPeople[2], category: "Research and Publications", replyCount: 0, upvoteCount: 2, createdAt: date(-3) },
    { id: 3, title: "Preparing for a scholarship interview", body: "Which parts of your research statement did interviewers ask about?", author: demoPeople[3], category: "Scholarships and Funding", replyCount: 0, upvoteCount: 3, createdAt: date(-4) },
  ],
  comments: [{ id: 1, threadId: 1, author: demoPeople[1], body: "Start with a question that you can investigate using data you can realistically access.", createdAt: date(-1) }],
  registrations: [{ id: 1, webinar: webinars[0], status: "REGISTERED", createdAt: date(-2) }],
  users: demoPeople.map(p => ({ ...p, enabled: true, suspended: false, createdAt: date(-90) })),
  contact: [] as Row[],
  faqs: [{ id: 1, question: "Is this a live platform?", answer: "This is an interactive prototype. All opportunities, activity, and actions are illustrative and stored in this browser only.", active: true }],
  audit: [{ id: 1, actorName: "Noor Hassan", action: "DEMO_INITIALIZED", entityType: "PROTOTYPE", createdAt: date(-1) }],
  learner: [{ id: 1, bio: demoPeople[0].bio, educationHistory: "BSc in Computer Science, University of Dhaka", cgpa: "3.88 / 4.00", ieltsScore: "8.0", nationality: "Bangladeshi", projects: "Satellite crop health monitoring", publications: "Interpretable ML Workshop Note (2025)" }],
  faculty: [{ id: 1, bio: demoPeople[1].bio, department: "Computer Science", researchInterests: "Machine learning, climate science", expertise: "Interpretable AI, Python", taughtCourses: "Statistical Learning; Responsible AI", publications: "Illustrative publication list · no verified publication claims." }],
  scholarly: [defaultScholarlyProfile],
  preferences: [defaultPreferences],
});
type Database = Record<string, Row[]>;
function load(): Database {
  try { const stored = localStorage.getItem(DATA_KEY); if (stored) return { ...initial(), ...JSON.parse(stored) }; } catch {}
  return initial();
}
let db = load();
function persist() {
  try { localStorage.setItem(DATA_KEY, JSON.stringify(db)); } catch { /* Works in memory if storage is unavailable. */ }
  window.dispatchEvent(new Event("insightnest:prototype-change"));
}
export function resetPrototype() {
  try { localStorage.removeItem(DATA_KEY); localStorage.removeItem(PROTOTYPE_AUTH_KEY); } catch {}
  window.location.reload();
}
export function prototypeAuth(role = "LEARNER", name?: string) {
  const user = demoPeople.find(p => p.roles.includes(role)) ?? demoPeople[0];
  return { accessToken: "prototype-only-not-a-jwt", refreshToken: "prototype-only-not-a-jwt", user: { ...user, fullName: name ?? user.fullName } };
}
export function prototypeUser(): Row {
  try { return JSON.parse(localStorage.getItem(PROTOTYPE_AUTH_KEY) ?? "null")?.user ?? demoPeople[0]; } catch { return demoPeople[0]; }
}
export function prototypeSnapshot() { return db; }
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const missing = () => response({ message: "This action is not included in the local prototype." }, 501);

export async function prototypeRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, "https://prototype.invalid");
  const p = url.pathname;
  const method = init.method ?? "GET";
  const body = typeof init.body === "string" ? JSON.parse(init.body) : {};
  const user = prototypeUser();
  const findId = () => Number(p.match(/\/(\d+)/)?.[1]);
  const add = (collection: string, value: Record<string, unknown>) => {
    const row = { ...value, id: Date.now(), createdAt: new Date().toISOString() };
    db[collection].unshift(row); persist(); return row;
  };
  const page = (rows: Row[]) => {
    let list = [...rows];
    const q = url.searchParams.get("q")?.toLowerCase();
    if (q) list = list.filter(r => JSON.stringify(r).toLowerCase().includes(q));
    ["status", "field", "region", "level", "type", "department", "category", "country"].forEach(key => {
      const value = url.searchParams.get(key);
      if (value) list = list.filter(r => String(r[key] ?? r.university?.[key] ?? "").toLowerCase().includes(value.toLowerCase()));
    });
    const roleFilter = url.searchParams.get("role");
    if (roleFilter) list = list.filter(r => Array.isArray(r.roles) && r.roles.includes(roleFilter));
    const universityId = url.searchParams.get("universityId");
    if (universityId) list = list.filter(r => (r.university?.id ?? r.program?.university?.id) === Number(universityId));
    const size = Math.max(1, Number(url.searchParams.get("size") ?? 20));
    const number = Math.max(0, Number(url.searchParams.get("page") ?? 0));
    return { content: list.slice(number * size, (number + 1) * size), page: { size, number, totalElements: list.length, totalPages: Math.ceil(list.length / size) } };
  };
  const change = (collection: string, changes: Record<string, unknown>) => {
    const row = db[collection].find(r => r.id === findId());
    if (!row) return response({ message: "Demo record not found." }, 404);
    Object.assign(row, changes); persist(); return response(row);
  };
  if (p.startsWith("/auth/")) return response(p.endsWith("logout") ? {} : prototypeAuth(body.role ?? "LEARNER", body.fullName));
  if (p === "/users/me") return response(user);
  if (p === "/users/me/settings") {
    if (method === "PUT") {
      if (body.fullName) {
        user.fullName = body.fullName;
        const dbUser = db.users.find(r => r.id === user.id);
        if (dbUser) dbUser.fullName = body.fullName;
      }
      if (body.scholarlyProfile) Object.assign(db.scholarly[0], body.scholarlyProfile);
      if (body.learnerProfile) Object.assign(db.learner[0], body.learnerProfile);
      if (body.facultyProfile) Object.assign(db.faculty[0], body.facultyProfile);
      if (body.preferences) Object.assign(db.preferences[0], body.preferences);
      persist();
    }
    return response({
      user,
      scholarlyProfile: db.scholarly[0],
      learnerProfile: db.learner[0],
      facultyProfile: db.faculty[0],
      preferences: db.preferences[0],
      activeSessionCount: 1,
    });
  }
  if (p === "/users/me/export") {
    return response({
      user,
      scholarlyProfile: db.scholarly[0],
      learnerProfile: db.learner[0],
      facultyProfile: db.faculty[0],
      preferences: db.preferences[0],
      savedItems: db.saved,
      programApplications: db.programApps,
      scholarshipApplications: db.scholarshipApps,
      blogPosts: [],
      forumThreads: db.threads,
    });
  }
  if (p === "/users/me/sessions/revoke-all") return response({ revokedCount: 0 });
  if (p === "/users/me/deactivate") return response({ status: "DEACTIVATED" });
  if (p === "/users/me/institution") {
    const uni = db.universities.find(u => u.id === body.universityId) ?? null;
    user.representedUniversityId = uni?.id ?? null;
    user.representedUniversityName = uni?.name ?? null;
    return response(user);
  }
  if (p === "/profile/faculty/availability") {
    Object.assign(db.scholarly[0], body);
    persist();
    return response(db.scholarly[0]);
  }
  if (p === "/users/me/password") return response({ message: "Demo only. No password was changed." });
  if (p.match(/^\/users\/\d+\/public$/)) {
    const person = db.users.find(r => r.id === findId()) ?? user;
    return response({
      ...person,
      joinedAt: person.createdAt,
      learnerProfile: person.roles.includes("LEARNER") ? db.learner[0] : undefined,
      facultyProfile: person.roles.includes("FACULTY") ? { ...db.faculty[0], bio: person.bio, researchInterests: person.field } : undefined,
      scholarlyProfile: db.scholarly[0],
      followerCount: 12,
      followingCount: 8,
      followedByMe: false,
    });
  }
  if (p.match(/^\/community\/users\/\d+\/network$/)) {
    return response({ followers: demoPeople.slice(0, 2), following: demoPeople.slice(1, 3) });
  }
  if (p.startsWith("/profiles/") || p.includes("/profile")) {
    const collection = p.includes("faculty") ? "faculty" : "learner";
    if (method !== "GET") { Object.assign(db[collection][0], body); persist(); }
    return response(db[collection][0]);
  }
  if (p === "/programs/facets") return response({ types: ["Masters", "PhD"], departments: ["Computer Science", "Environmental Science", "Public Health"], countries: ["United Kingdom", "Switzerland", "Singapore"] });
  if (p === "/scholarships/facets") return response({ regions: ["United Kingdom", "Switzerland", "Singapore"], levels: ["Masters", "PhD"], currencies: ["GBP", "CHF", "SGD"] });
  if (p === "/funding/workspace/me") {
    return response({
      totalCommittedUsd: 15500,
      activeGrantsCount: 3,
      pledgesCount: 3,
      completedMilestonesFundedCount: 2,
      weightedDisclosureAvg: 88,
      unlockedNdaCount: 1,
      shortlistedCount: 2,
      pledges: [],
      ndaVault: [],
      labReportsFeed: [],
      shortlistedCampaigns: [],
    });
  }
  if (p === "/admin/test-users" && method === "DELETE") return response({ deletedUsers: 0 });
  if (p === "/research/requests/owned") return response(db.requests.filter(r => r.project.createdBy?.id === user.id || user.roles.includes("ADMIN")));
  if (p.match(/^\/research\/requests\/\d+$/)) return change("requests", body);
  if (p.endsWith("/join")) {
    if (db.requests.some(r => r.project.id === findId() && r.requester.id === user.id)) return response({ message: "You already have a sample request for this project." }, 409);
    return response(add("requests", { ...body, project: db.projects.find(r => r.id === findId()), requester: user, status: "PENDING" }));
  }
  if (p.endsWith("/apply")) {
    const isProgram = p.startsWith("/programs");
    const collection = isProgram ? "programApps" : "scholarshipApps";
    const key = isProgram ? "program" : "scholarship";
    if (db[collection].some(r => r[key].id === findId() && r.status !== "WITHDRAWN")) return response({ message: "You already have a sample application for this opportunity." }, 409);
    return response(add(collection, { ...body, [key]: db[isProgram ? "programs" : "scholarships"].find(r => r.id === findId()), learner: user, status: "PENDING" }));
  }
  if (p.includes("/applications")) {
    const collection = p.startsWith("/programs") ? "programApps" : "scholarshipApps";
    if (method !== "GET") return change(collection, p.endsWith("/withdraw") ? { status: "WITHDRAWN" } : { ...body, ...(method === "PUT" ? { status: "PENDING", updatedAt: date(0) } : {}) });
    return response(p.endsWith("/me") ? db[collection] : page(db[collection]));
  }
  if (p === "/saved-items" && method === "GET") return response(db.saved);
  if (p === "/saved-items" && method === "POST") {
    const collection = ({ UNIVERSITY: "universities", PROGRAM: "programs", SCHOLARSHIP: "scholarships", RESEARCH_PROJECT: "projects", RESOURCE: "resources", WEBINAR: "webinars" } as Record<string, string>)[body.itemType];
    const item = db[collection]?.find(r => r.id === body.itemId);
    return response(add("saved", { ...body, title: item?.title ?? item?.name ?? "Saved demo opportunity" }));
  }
  if (p.startsWith("/saved-items/") && method === "DELETE") { db.saved = db.saved.filter(r => r.id !== findId()); persist(); return response({}); }
  if (p === "/notifications/read-all") { db.notifications.forEach(r => { r.readAt = date(0); }); persist(); return response({}); }
  if (p.endsWith("/read")) return change("notifications", { readAt: date(0) });
  if (p === "/messages/unread-count") return response({ unreadCount: db.messages.reduce((sum, m) => sum + m.unreadCount, 0) });
  if (p.match(/^\/messages\/\d+\/reply$/)) {
    const conversation = db.messages.find(r => r.id === findId());
    if (!conversation) return response({ message: "Conversation not found." }, 404);
    const message = { id: Date.now(), body: body.body, sender: user, sentAt: date(0), readByRecipient: false };
    conversation.messages.push(message); conversation.lastPreview = body.body; conversation.lastMessageAt = date(0); persist(); return response(message);
  }
  if (p.match(/^\/messages\/\d+$/)) {
    const conversation = db.messages.find(r => r.id === findId());
    if (conversation) { conversation.unreadCount = 0; persist(); return response(conversation); }
    return response({ message: "Conversation not found." }, 404);
  }
  if (p === "/messages" && method === "POST") return response(add("messages", { subject: body.subject, otherParty: db.users.find(r => r.id === body.recipientId || r.email === body.recipientEmail) ?? demoPeople[1], unreadCount: 0, lastPreview: body.body, lastMessageAt: date(0), messages: [{ id: Date.now(), body: body.body, sender: user, sentAt: date(0) }] }));
  if (p.match(/^\/webinars\/\d+\/(register|cancel)$/)) {
    const existing = db.registrations.find(r => r.webinar.id === findId());
    if (existing) { existing.status = p.endsWith("cancel") ? "CANCELED" : "REGISTERED"; persist(); return response(existing); }
    return response(add("registrations", { webinar: db.webinars.find(r => r.id === findId()), status: "REGISTERED" }));
  }
  if (p === "/webinars/registrations/me") return response(db.registrations);
  if (p.match(/^\/forums\/threads\/\d+\/comments$/)) return response(method === "GET" ? page(db.comments.filter(r => r.threadId === findId())) : add("comments", { ...body, threadId: findId(), author: user }));
  if (p === "/admin/stats") return response({
    users: db.users.length, universities: db.universities.length, programs: db.programs.length, scholarships: db.scholarships.length,
    researchProjects: db.projects.length, resources: db.resources.length, webinars: db.webinars.length, threads: db.threads.length,
    fundingCampaigns: 6, academicVenues: 32, blogPosts: 5, facultyProfiles: 3,
    pendingProgramApplications: db.programApps.filter(a => a.status === "PENDING").length,
    pendingScholarshipApplications: db.scholarshipApps.filter(a => a.status === "PENDING").length,
    pendingJoinRequests: db.requests.filter(a => a.status === "PENDING").length, newContactMessages: db.contact.length,
  });
  if (p === "/admin/audit-logs") return response(page(db.audit));
  if (p === "/agent/matchmaker") return response(db.projects.filter(r => r.status === "OPEN").map((project, i) => ({ project, score: Math.max(55, 96 - i * 7), rationale: `Demo match: ${project.tags.split(",").slice(0, 2).join(" and ")} overlap with this sample profile. Illustrative score only.` })));
  if (p === "/agent/digest") return response({ generatedAt: date(0), urgent: db.scholarships.slice(0, 2).map(s => ({ type: "SCHOLARSHIP", id: s.id, title: s.title, deadline: s.deadline, subtitle: s.funder, tracked: true })), approaching: db.projects.slice(0, 2).map(r => ({ type: "RESEARCH_PROJECT", id: r.id, title: r.title, deadline: r.deadline, tracked: true })), webinars: db.webinars.map(w => ({ type: "WEBINAR", id: w.id, title: w.title, deadline: w.scheduledAt, tracked: false })) });
  if (p === "/agent/counsellor") return response({ reply: "Demo response · not live AI. For this sample profile, explore the MPhil in Machine Learning and the Global Research Fellowship. Compare eligibility, prepare a concise research statement, and contact a supervisor whose methods align with your interests.", citations: [{ type: "PROGRAM", id: 1, title: programs[0].name, subtitle: "Sample opportunity" }, { type: "SCHOLARSHIP", id: 1, title: demoScholarships[0].title, subtitle: "Fictional award" }] });
  if (p === "/agent/librarian") return response({ answer: "Demo response · not a literature search. Start with the research proposal guide to structure your question, then use the interpretable machine learning notes to plan your reading. These are illustrative resources, not verified research publications.", sources: resources.slice(0, 2).map(r => ({ resourceId: r.id, title: r.title, author: r.author, year: r.year, relevance: "Illustrative source in the prototype library." })) });
  if (p === "/agent/sentinel/run") { add("notifications", { title: "Your sample digest", message: "Your local deadline digest is ready.", readAt: null }); return response({}); }
  const collections: Record<string, string> = { universities: "universities", programs: "programs", scholarships: "scholarships", "research/projects": "projects", resources: "resources", webinars: "webinars", "forums/threads": "threads", messages: "messages", notifications: "notifications", users: "users", contact: "contact", faqs: "faqs" };
  for (const [route, collection] of Object.entries(collections)) {
    if (p !== `/${route}` && !p.startsWith(`/${route}/`)) continue;
    if (p === `/${route}`) {
      if (method === "GET") return response(collection === "faqs" ? db[collection] : page(db[collection]));
      if (init.body instanceof FormData) {
        const file = init.body.get("file");
        if (!(file instanceof File) || file.size > 20 * 1024 * 1024 || !/\.(pdf|docx?|pptx?|csv|json|zip|txt|md)$/i.test(file.name)) return response({ message: "Choose PDF, DOC, DOCX, PPT, PPTX, CSV, JSON, ZIP, TXT, or MD up to 20 MB." }, 400);
        return response(add(collection, { title: init.body.get("title") ?? file.name, fileName: file.name, fileSize: file.size, publicAccess: true, uploader: user, description: "Local demo metadata only; uploaded file contents are not stored." }));
      }
      return response(add(collection, { ...body, author: user, createdBy: user }));
    }
    if (method === "DELETE") { db[collection] = db[collection].filter(r => r.id !== findId()); persist(); return response({}); }
    if (method !== "GET") return change(collection, body);
    const row = db[collection].find(r => r.id === findId());
    return row ? response(row) : response({ message: "Demo record not found." }, 404);
  }
  return missing();
}

let documentUrl = "";
export function prototypeDocumentUrl() {
  if (documentUrl) return documentUrl;
  const stream = "BT /F1 20 Tf 50 740 Td (InsightNest - Demo Resource) Tj 0 -35 Td /F1 12 Tf (Illustrative document only. Not a real academic publication.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  documentUrl = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  return documentUrl;
}
