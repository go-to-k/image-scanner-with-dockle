import { awscdk, Component } from 'projen';
import { GithubCredentials, PullRequestLintTrigger } from 'projen/lib/github';
import { JobStep } from 'projen/lib/github/workflows-model';
import { TrailingComma, Transform } from 'projen/lib/javascript';
const project = new awscdk.AwsCdkConstructLibrary({
  author: 'go-to-k',
  authorAddress: '24818752+go-to-k@users.noreply.github.com',
  majorVersion: 2,
  cdkVersion: '2.178.1',
  defaultReleaseBranch: 'main',
  projenCredentials: GithubCredentials.fromApp(),
  jsiiVersion: '~5.8.0',
  name: 'image-scanner-with-dockle',
  projenrcTs: true,
  repositoryUrl: 'https://github.com/go-to-k/image-scanner-with-dockle',
  description: 'Scan container images with Dockle in CDK deployment',
  prettier: true,
  prettierOptions: {
    settings: {
      singleQuote: true,
      jsxSingleQuote: true,
      trailingComma: TrailingComma.ALL,
      semi: true,
      printWidth: 100,
    },
  },
  eslintOptions: {
    dirs: ['src'],
    prettier: true,
    ignorePatterns: [
      'example/**/*',
      'lambda/**/*',
      'test/assets/**/*',
      'test/*.snapshot/**/*',
      '*.d.ts',
    ],
  },
  jestOptions: {
    configFilePath: 'jest.config.json',
    jestConfig: {
      testEnvironment: 'node',
      roots: ['<rootDir>/test'],
      testMatch: ['**/*.test.ts'],
      transform: {
        '^.+\\.tsx?$': new Transform('ts-jest'),
      },
      snapshotSerializers: ['<rootDir>/test/snapshot-plugin.ts'],
    },
  },
  license: 'Apache-2.0',
  keywords: [
    'aws',
    'cdk',
    'aws-cdk',
    'docker',
    'dockle',
    'ecs',
    'ecr',
    'fargate',
    'container',
    'security',
  ],
  gitignore: ['*.js', '*.d.ts', 'cdk.out/'],
  githubOptions: {
    pullRequestLintOptions: {
      // pull_request_target is restricted on public repos by default; the lint needs no write token
      trigger: PullRequestLintTrigger.PULL_REQUEST,
      semanticTitleOptions: {
        types: ['feat', 'fix', 'chore', 'docs', 'test', 'refactor', 'ci'],
      },
    },
  },
  workflowNodeVersion: '24',
  npmTrustedPublishing: true,
  releaseEnvironment: 'npm-publish',
  jsiiReleaseVersion: '0.3.16',
  // deps: [],                /* Runtime dependencies of this module. */
  // description: undefined,  /* The description is just a string that helps people understand the purpose of the package. */
  // devDeps: [],             /* Build dependencies for this module. */
  // packageName: undefined,  /* The "name" in package.json. */
});
project.setScript('integ:deploy', "npx cdk deploy --app='./test/integ.js'");
project.setScript('integ:destroy', "npx cdk destroy --app='./test/integ.js'");
project.projectBuild.compileTask.prependExec(
  'yarn install --non-interactive --frozen-lockfile && yarn build',
  {
    cwd: 'assets/lambda',
  },
);
// actions/checkout defaults to persist-credentials: true, which leaves the job token in
// .git/config for every later step (dependency install scripts included). Turn it off for
// every checkout that is not handed an explicit token: the only ones that are (self-mutation)
// push with the persisted credentials. projen has no option for this, so rewrite the jobs
// after every component (including the release workflow, rendered in preSynthesize) added them.
// The build job's steps are a lazy function rendered at synth, so wrap it rather than map it.
class CheckoutWithoutPersistedCredentials extends Component {
  public preSynthesize(): void {
    for (const workflow of project.github?.workflows ?? []) {
      for (const [id, job] of Object.entries(workflow.jobs)) {
        if (!('steps' in job)) continue;
        const steps: unknown = job.steps;
        if (typeof steps === 'function') {
          const lazy = () => withoutPersistedCredentials((steps as () => JobStep[])());
          workflow.updateJob(id, { ...job, steps: lazy as unknown as JobStep[] });
        } else if (Array.isArray(steps) && steps.some(isUnpersistable)) {
          workflow.updateJob(id, { ...job, steps: withoutPersistedCredentials(steps) });
        }
      }
    }
  }
}
function isUnpersistable(step: JobStep): boolean {
  return !!step.uses?.startsWith('actions/checkout@') && step.with?.token === undefined;
}
function withoutPersistedCredentials(steps: JobStep[]): JobStep[] {
  return steps.map((s) =>
    isUnpersistable(s) ? { ...s, with: { ...s.with, 'persist-credentials': false } } : s,
  );
}
new CheckoutWithoutPersistedCredentials(project);

project.synth();
