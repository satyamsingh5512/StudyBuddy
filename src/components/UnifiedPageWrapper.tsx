import React from 'react';
import { cn } from '@/lib/utils';

interface UnifiedPageWrapperProps {
    children?: React.ReactNode;
    className?: string;
}

/**
 * Shared page container. It used to mount a decorative grid and a blurred
 * gradient sweep behind every page; the theme is flat, so the page colour
 * now comes from `body` alone.
 */
export default function UnifiedPageWrapper({ children, className }: UnifiedPageWrapperProps) {
    return (
        <div className={cn("relative z-10 w-full min-h-screen", className)}>
            {children}
        </div>
    );
}
