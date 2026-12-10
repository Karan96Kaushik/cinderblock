import { defineBackend } from '@aws-amplify/backend'
import { FunctionUrlAuthType, HttpMethod, InvokeMode } from 'aws-cdk-lib/aws-lambda'
import { amplifyTest } from './functions/test/resource'
import { aiExtractJson } from './functions/ai-extract-json/resource'
import { aiChat } from './functions/ai-chat/resource'
import { reportIssue } from './functions/report-issue/resource'
import { aiScopeJudge } from './functions/ai-scope-judge/resource'

import { aiFoodLog } from './functions/ai-food-log/resource'
import { aiParseBca } from './functions/ai-parse-bca/resource'
import { aiOnboardingPlan } from './functions/ai-onboarding-plan/resource'


/**
 * Amplify Gen 2 backend — functions only.
 * User auth remains on Supabase; this stack does not define Cognito.
 *
 * CORS is configured only on the Function URL. Do not also set
 * Access-Control-* headers in the Lambda handler — AWS merges both and can
 * produce an invalid value like: *, https://www.example.com
 */
const backend = defineBackend({
  amplifyTest,
  aiExtractJson,
  aiChat,
  reportIssue,
  aiScopeJudge,
  aiFoodLog,
  aiParseBca,
  aiOnboardingPlan,
})

const cors = {
  allowedOrigins: ['*'],
  allowedHeaders: ['authorization', 'content-type'],
  allowedMethods: [HttpMethod.POST],
}

/**
 * Handlers return an API Gateway proxy result. Lambda copies `body` to the
 * HTTP response only when the Function URL invoke mode is BUFFERED.
 *
 * ai-chat used to set RESPONSE_STREAM. Dropping `invokeMode` does not clear
 * that on an existing URL: the URL keeps streaming and the HTTP body becomes
 * the proxy object (`{"statusCode":200,"body":"{\"ok\":true,...}"}`).
 * Set BUFFERED on every URL so a deploy writes the property explicitly.
 */
const functionUrlOptions = {
  authType: FunctionUrlAuthType.NONE,
  cors,
  invokeMode: InvokeMode.BUFFERED,
}

const testFunctionUrl = backend.amplifyTest.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiExtractJsonUrl = backend.aiExtractJson.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiChatUrl = backend.aiChat.resources.lambda.addFunctionUrl(functionUrlOptions)

const reportIssueUrl = backend.reportIssue.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiScopeJudgeUrl = backend.aiScopeJudge.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiFoodLogUrl = backend.aiFoodLog.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiParseBcaUrl = backend.aiParseBca.resources.lambda.addFunctionUrl(functionUrlOptions)

const aiOnboardingPlanUrl =
  backend.aiOnboardingPlan.resources.lambda.addFunctionUrl(functionUrlOptions)

backend.addOutput({
  custom: {
    testFunctionUrl: testFunctionUrl.url,
    aiExtractJsonUrl: aiExtractJsonUrl.url,
    aiChatUrl: aiChatUrl.url,
    reportIssueUrl: reportIssueUrl.url,
    aiScopeJudgeUrl: aiScopeJudgeUrl.url,

    aiFoodLogUrl: aiFoodLogUrl.url,

    aiParseBcaUrl: aiParseBcaUrl.url,

    aiOnboardingPlanUrl: aiOnboardingPlanUrl.url,

  },
})
