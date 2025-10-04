import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';

import { Button } from './Button';
import { SvgExpandArrow } from './icons/v0';
import { Menu } from './Menu';
import { Popover } from './Popover';
import { Text } from './Text';
import { theme } from './theme';
import { View } from './View';

function isValueOption<Value>(
  option: readonly [Value, string] | typeof Menu.line,
): option is [Value, string] {
  return option !== Menu.line;
}

export type SelectOption<Value = string> = [Value, string] | typeof Menu.line;

type SelectProps<Value> = {
  id?: string;
  bare?: boolean;
  options: Array<readonly [Value, string] | typeof Menu.line>;
  value: Value;
  defaultLabel?: string;
  onChange?: (newValue: Value) => void;
  disabled?: boolean;
  disabledKeys?: Value[];
  style?: CSSProperties;
  popoverStyle?: CSSProperties;
  className?: string;
  enableTypeAhead?: boolean;
};

/**
 * @param {Array<[string, string]>} options - An array of options value-label pairs.
 * @param {string} value - The currently selected option value.
 * @param {string} [defaultLabel] - The label to display when the selected value is not in the options.
 * @param {function} [onChange] - A callback function invoked when the selected value changes.
 * @param {CSSProperties} [style] - Custom styles to apply to the selected button.
 * @param {string[]} [disabledKeys] - An array of option values to disable.
 * @param {boolean} [enableTypeAhead] - Enable type-ahead filtering to search through options by typing.
 *
 * @example
 * // Usage:
 * // <Select options={[['1', 'Option 1'], ['2', 'Option 2']]} value="1" onChange={handleOnChange} />
 * // <Select options={[['1', 'Option 1'], ['2', 'Option 2']]} value="3" defaultLabel="Select an option"  onChange={handleOnChange} />
 * // <Select options={longOptionsList} value="1" enableTypeAhead onChange={handleOnChange} />
 */
export function Select<const Value = string>({
  id,
  bare,
  options,
  value,
  defaultLabel = '',
  onChange,
  disabled = false,
  disabledKeys = [],
  style = {},
  popoverStyle = {},
  className,
  enableTypeAhead = false,
}: SelectProps<Value>) {
  const targetOption = options
    .filter(isValueOption)
    .find(option => option[0] === value);

  const triggerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Clear search text after a timeout
  useEffect(() => {
    if (searchText && enableTypeAhead) {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      searchTimeoutRef.current = setTimeout(() => {
        setSearchText('');
      }, 1000);
    }
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [searchText, enableTypeAhead]);

  // Reset search text when menu closes
  useEffect(() => {
    if (!isOpen) {
      setSearchText('');
    }
  }, [isOpen]);

  // Filter options based on search text
  const filteredOptions = enableTypeAhead && searchText
    ? options.filter(option => {
        if (!isValueOption(option)) return true; // Keep menu lines
        return option[1].toLowerCase().includes(searchText.toLowerCase());
      })
    : options;

  return (
    <>
      <Button
        ref={triggerRef}
        id={id}
        variant={bare ? 'bare' : 'normal'}
        isDisabled={disabled}
        onPress={() => {
          setIsOpen(true);
        }}
        style={style}
        className={className}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 5,
            width: '100%',
          }}
        >
          <span
            style={{
              textAlign: 'left',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              width: 'calc(100% - 7px)',
            }}
          >
            {targetOption ? targetOption[1] : defaultLabel}
          </span>
          <SvgExpandArrow
            style={{
              width: 7,
              height: 7,
              color: 'inherit',
            }}
          />
        </View>
      </Button>

      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={isOpen}
        onOpenChange={() => setIsOpen(false)}
        style={popoverStyle}
      >
        <View
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            if (!enableTypeAhead) return;
            
            // Handle alphanumeric keys and space for type-ahead
            if (e.key.length === 1 && /[\w\s]/.test(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              setSearchText(prev => prev + e.key);
            } else if (e.key === 'Backspace' && searchText) {
              e.preventDefault();
              e.stopPropagation();
              setSearchText(prev => prev.slice(0, -1));
            } else if (e.key === 'Escape' && searchText) {
              e.preventDefault();
              e.stopPropagation();
              setSearchText('');
            }
          }}
        >
          {enableTypeAhead && searchText && (
            <View
              style={{
                padding: '8px 10px',
                backgroundColor: theme.menuBackground,
                borderBottom: '1px solid ' + theme.menuBorder,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  color: theme.menuItemText,
                }}
              >
                Search: <strong>{searchText}</strong>
              </Text>
            </View>
          )}
          <Menu
            onMenuSelect={item => {
              onChange?.(item);
              setIsOpen(false);
            }}
            items={filteredOptions.map(item =>
              item === Menu.line
                ? Menu.line
                : {
                    name: item[0],
                    text: item[1],
                    disabled: disabledKeys.includes(item[0]),
                  },
            )}
            getItemStyle={option => {
              if (targetOption && targetOption[0] === option.name) {
                return { fontWeight: 'bold' };
              }
              return {};
            }}
          />
        </View>
      </Popover>
    </>
  );
}
