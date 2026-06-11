import { graphql } from '@keystone-6/core';
import { authMutations } from './auth';
import { dashboardQueries } from './dashboard';
import { reportQueries } from './reports';
import { operationMutations } from './operations';

/**
 * Combines all custom queries & mutations into a single graphql extension
 * passed to Keystone's `extendGraphqlSchema`.
 */
export const extendGraphqlSchema = graphql.extend(() => ({
  query: {
    ...dashboardQueries,
    ...reportQueries,
  },
  mutation: {
    ...authMutations,
    ...operationMutations,
  },
}));
