import axios from "axios";
import { JiraConfig, JiraIssue } from "../types/jira";
console.log("🟣 LIB/JIRA.TS CHARGÉ");

export async function fetchJira(config: JiraConfig, path: string, params: any = {}, method = "GET", data: any = null) {
  try {
    const response = await axios.post("/api/jira/proxy", {
      ...config,
      path,
      params,
      method,
      data,
    });
    return response.data;
  } catch (error: any) {
    throw error.response?.data || error;
  }
}

export async function testConnection(config: JiraConfig) {
  return fetchJira(config, "/rest/api/2/myself");
}


export async function searchIssues(
  config: JiraConfig,
  jql: string,
  expand: string[] = [],
  fields: string[] = [
    "*all",
  ]
) {
  console.log("🔴 SEARCHISSUES APPELÉE");
  console.log("========================================");
  console.log("🔵 SEARCH ISSUES - NOUVELLE SYNCHRONISATION");
  console.log("========================================");

  console.log("📌 JQL :", jql);
  console.log("📌 Champs demandés :", fields.length);

  let issues: JiraIssue[] = [];
  let startAt = 0;
  const maxResults = 100;
  let total = 0;

  do {
    console.log("");
    console.log("🔎 Requête Jira");
    console.log("   startAt :", startAt);
    console.log("   maxResults :", 100);

    const data = await fetchJira(
      config,
      "/rest/api/3/search/jql",
      {
        jql,
        fields,
        maxResults: 100,
        startAt,
        ...(expand.length > 0 ? { expand: expand.join(",") } : {}),
      }
    );

    console.log("📥 Réponse Jira reçue");
    console.log("   Nombre de tickets reçus :", data.issues?.length || 0);
    console.log("   Total Jira :", data.total);

    issues = issues.concat(data.issues || []);

    total = data.total || 0;

    console.log("   Total tickets actuellement :", issues.length);

    startAt += maxResults;

  } while (
    issues.length < total &&
    startAt < 1500
  );
  console.log("");
  console.log("========================================");
  console.log("🟢 FIN SEARCH ISSUES");
  console.log("========================================");

  console.log("📊 TOTAL TICKETS RETOURNÉS :", issues.length);
  console.log("📊 TOTAL JIRA :", total);

  console.log("");
  console.log("📋 SPRINT + STORY POINTS PAR TICKET");
  console.log("----------------------------------------");

  issues.forEach((issue: any) => {

    const sprint =
      issue.fields?.customfield_10020 ||
      issue.fields?.customfield_10500 ||
      issue.fields?.sprint ||
      null;

    const storyPoints =
      issue.fields?.customfield_10016 ??
      issue.fields?.customfield_10508 ??
      null;

    console.log(
      `${issue.key} | ` +
      `Sprint = ${JSON.stringify(sprint)} | ` +
      `Story Points = ${storyPoints}`
    );
  });

  console.log("----------------------------------------");

  console.log("");
  console.log("📦 OBJET COMPLET DU PREMIER TICKET :");

  if (issues.length > 0) {
    console.log(
      JSON.stringify(issues[0], null, 2)
    );
  } else {
    console.log("⚠️ Aucun ticket retourné.");
  }

  console.log("");
  console.log("========================================");
  console.log("🏁 SEARCH ISSUES TERMINÉ");
  console.log("========================================");

  return issues;
}
export async function getBoardSprints(
  config: JiraConfig,
  boardId: number
) {
  console.log("🟣 RÉCUPÉRATION DES SPRINTS JIRA");
  console.log("Board ID :", boardId);

  try {
    const data = await fetchJira(
      config,
      `/rest/agile/1.0/board/${boardId}/sprint`,
      {
        state: "future,active,closed",
        maxResults: 50
      }
    );

    console.log("🟢 SPRINTS JIRA REÇUS :", data.values?.length || 0);
    console.log("📋 SPRINTS :", data.values);

    return data.values || [];
  } catch (error) {
    console.error("🔴 ERREUR RÉCUPÉRATION SPRINTS :", error);
    return [];
  }
}

export async function getChangelog(config: JiraConfig, issueId: string) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}/changelog`);
}

export async function updateIssue(config: JiraConfig, issueId: string, data: any) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}`, {}, 'PUT', data);
}

export async function moveIssueToSprint(config: JiraConfig, sprintId: number, issueIds: string[]) {
  return fetchJira(config, `/rest/agile/1.0/sprint/${sprintId}/issue`, {}, 'POST', { issues: issueIds });
}

export async function moveIssueToBacklog(config: JiraConfig, issueIds: string[]) {
  return fetchJira(config, `/rest/agile/1.0/backlog/issue`, {}, 'POST', { issues: issueIds });
}

export async function addIssueComment(config: JiraConfig, issueId: string, comment: string) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}/comment`, {}, 'POST', { body: comment });
}
