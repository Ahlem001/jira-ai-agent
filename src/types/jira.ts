export interface Sprint {
  id: number;
  name: string;
}

export interface JiraConfig {
  url: string;
  email: string;
  token: string;
  role?: 'admin' | 'user';
}

export interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary: string;
    priority: { name: string };
    status: { name: string; statusCategory: { name: string } };
    assignee?: { 
      displayName: string;
      accountId?: string;
      name?: string;
      key?: string;
      avatarUrls?: Record<string, string>;
    };
    created: string;
    customfield_10016?: number;
    customfield_10004?: number;
    customfield_10008?: number;
    customfield_10002?: number;
    customfield_10005?: number;
    customfield_10106?: number;
    customfield_10010?: number;
    customfield_10006?: number;
    customfield_10101?: number;
    customfield_10508?: number;
    customfield_10900?: string; // Project Interface
    customfield_15300?: string; // Regression (Yes/No)
    customfield_11300?: any;    // BUG Label
    customfield_10500?: any;    // Sprint
    labels: string[];
    resolution: { name: string } | null;
    resolutiondate?: string | null;
    issuelinks?: {
      id: string;
      type: { name: string; inward: string; outward: string };
      inwardIssue?: { key: string; fields: any };
      outwardIssue?: { key: string; fields: any };
    }[];
    timeoriginalestimate?: number;
    timespent?: number;
    aggregatetimeoriginalestimate?: number;
    updated: string;
    comment?: {
      total: number;
      comments: any[];
    };
    sprint?: { name: string; id: number }[];
    [key: string]: any;
  };
  changelog?: {
    histories: {
      id: string;
      created: string;
      items: {
        field: string;
        fromString: string;
        toString: string;
      }[];
    }[];
  };
}

export interface CarryOverData {
  issue: JiraIssue;
  transfers: number;
  history: string[];
  initialSprint: string;
  currentSprint: string;
  risk: "green" | "orange" | "red";
}
