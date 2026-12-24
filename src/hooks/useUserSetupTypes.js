import { useUserList } from './useUserList';
import { SETUP_TYPES } from '../utils/tradeContext';

// Thin wrapper over the shared list factory, see useUserList (issue #216).
// The setup types a trader picks from in the journal and in the backtest.
export function useUserSetupTypes() {
  const { all, add, remove } = useUserList(SETUP_TYPES, 'setupTypes');
  return { allSetupTypes: all, addSetupType: add, removeSetupType: remove };
}
