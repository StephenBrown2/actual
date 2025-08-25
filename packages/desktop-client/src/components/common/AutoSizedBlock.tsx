import {
  useState,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type CSSProperties,
  type MouseEventHandler,
} from 'react';

type AutoSizedBlockProps = {
  children: ReactNode;
  maxFontSize?: number;
  minFontSize?: number;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  onContextMenu?: MouseEventHandler;
  'data-cellname'?: string;
  horizontalPadding?: number;
  maxWidth?: string | number;
};

export function AutoSizedBlock({
  children,
  maxFontSize = 30,
  minFontSize = 10,
  className,
  style,
  onClick,
  onContextMenu,
  'data-cellname': dataCellname,
  horizontalPadding = 0,
  maxWidth,
}: AutoSizedBlockProps) {
  const [fontSize, setFontSize] = useState(maxFontSize);
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const text = textRef.current;

    if (!container || !text) {
      return;
    }

    const measureAndResize = () => {
      // Get the container's actual width
      const containerWidth = container.getBoundingClientRect().width;
      const availableWidth = containerWidth - horizontalPadding * 2;

      // If available width is too small, use minimum font size
      if (availableWidth <= 20) {
        console.log(
          'Available width too small, using minFontSize:',
          minFontSize,
        );
        setFontSize(minFontSize);
        return;
      }

      // Get computed styles from the actual text element for accurate measurement
      const computedStyle = getComputedStyle(text);

      // Create a temporary element to measure text width
      const measureElement = document.createElement('span');
      measureElement.style.position = 'absolute';
      measureElement.style.visibility = 'hidden';
      measureElement.style.whiteSpace = 'nowrap';
      measureElement.style.fontFamily = computedStyle.fontFamily;
      measureElement.style.fontWeight =
        style?.fontWeight?.toString() || computedStyle.fontWeight;
      measureElement.style.letterSpacing = computedStyle.letterSpacing;
      measureElement.textContent =
        typeof children === 'string' ? children : text.textContent || '';

      document.body.appendChild(measureElement);

      let currentFontSize = minFontSize;

      // Binary search for the optimal font size
      let low = minFontSize;
      let high = maxFontSize;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        measureElement.style.fontSize = `${mid}px`;
        const textWidth = measureElement.getBoundingClientRect().width;

        if (textWidth <= availableWidth) {
          currentFontSize = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      document.body.removeChild(measureElement);
      setFontSize(currentFontSize);
    };

    // Longer delay to ensure DOM is stable
    const timeoutId = setTimeout(() => {
      measureAndResize();
    }, 100);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    children,
    maxFontSize,
    minFontSize,
    style?.fontWeight,
    horizontalPadding,
  ]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        maxWidth: maxWidth || '100%',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        ref={textRef}
        onClick={onClick}
        onContextMenu={onContextMenu}
        data-cellname={dataCellname}
        className={className}
        style={{
          ...style,
          fontSize: `${fontSize}px`,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          paddingLeft: horizontalPadding,
          paddingRight: horizontalPadding,
          maxWidth: '100%',
          width: 'auto',
          display: 'inline-block',
        }}
      >
        {children}
      </div>
    </div>
  );
}
